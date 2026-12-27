#!/usr/bin/env ruby
# encoding: UTF-8
#
# validate-content.rb — 포스트 프론트매터 유효성 검사
#
# 용도:
#   content/posts/ 하위 모든 index.md 파일의 YAML 프론트매터를 읽어
#   필수 필드 존재 여부, 타입, 허용 값 등을 검사한다.
#   content/posts/ 바로 아래에 놓인 단독 Markdown 파일은 포스트 번들 규칙 위반으로 차단한다.
#   오류가 하나라도 있으면 exit 1로 종료하므로 CI/CD 게이트로 사용 가능하다.
#
# 검사 항목:
#   - 필수 필드: title, date, draft, slug, categories
#   - title, slug: 비어 있지 않은 문자열
#   - slug: 소문자 영문·숫자·하이픈만
#   - slug가 같은 글(같은 URL) 금지, 목록 페이지 경로와 겹치는 `page` 금지
#   - date: 유효한 날짜/시간 값
#   - updated: 제공된 경우 유효한 날짜/시간
#   - draft: false만 허용 (초안 비공개 원칙, ADR 006)
#   - categories: 정확히 1개, 허용값 [thoughts, entertainment, tech]
#   - formats: 제공된 경우 정확히 1개, 허용값 [link]
#   - formats: [link]이면 external_url이 유효한 http/https URL이어야 함
#   - tags: 제공된 경우 배열이어야 하고, 각 항목은 scripts/tag-map.json에 등록된 slug여야 함
#   - summary: 제공된 경우 문자열이어야 함
#   - subtitle: 제공된 경우 문자열이어야 함
#   - subtitle과 summary는 함께 쓸 수 없음 (ADR 007)
#   - content/posts/<entry_id>/index.md 번들 규칙
#   - url 필드 사용 시 경고 (slug 사용 권장)
#   - external_url이 있는데 formats: ["link"]가 없으면 경고
#   - 제어문자 포함 시 경고
#   - 영상 파일: mp4만 허용, 한 개 10MB, 사이트 전체 300MB까지 (ADR 010)
#
# 실행:
#   ruby scripts/validate-content.rb
#
# CI에서 자동 실행:
#   .github/workflows/deploy-github-pages.yml 배포 워크플로우에서 실행됨

require "yaml"
require "date"
require "time"
require "uri"
require "json"

ROOT = File.expand_path("..", __dir__)
POST_GLOB = File.join(ROOT, "content", "posts", "**", "index.md")
UNBUNDLED_POST_GLOB = File.join(ROOT, "content", "posts", "*.md")
FRONT_MATTER_RE = /\A---\s*\n(.*?)\n---\s*(?:\n|\z)/m
ENTRY_ID_RE = /\A\d{8}-\d{4}\z/
ALLOWED_CONTROL_CODEPOINTS = [9, 10, 13].freeze
SLUG_RE = /\A[a-z0-9]+(?:-[a-z0-9]+)*\z/

ALLOWED_CATEGORIES = %w[thoughts entertainment tech].freeze
ALLOWED_FORMATS = %w[link].freeze
REQUIRED_KEYS = %w[title date draft slug categories].freeze
TAG_MAP_PATH = File.join(ROOT, "scripts", "tag-map.json")
VIDEO_GLOB = File.join(ROOT, "{content,static,assets}", "**", "*.{mp4,mov,m4v,webm,mkv,avi,3gp}")
# scripts/prepare_video.py의 MAX_BYTES와 같은 값
VIDEO_MAX_BYTES = 10_000_000
VIDEO_TOTAL_MAX_BYTES = 300_000_000
KNOWN_TAG_SLUGS = JSON.parse(File.read(TAG_MAP_PATH, mode: "r:UTF-8")).values.freeze

def rel(path)
  path.sub(%r{\A#{Regexp.escape(ROOT)}/?}, "")
end

def parse_front_matter(path)
  src = File.read(path, mode: "r:UTF-8")
  match = src.match(FRONT_MATTER_RE)
  return [:error, "missing YAML front matter"] unless match

  yaml = YAML.safe_load(match[1], permitted_classes: [Time, Date], aliases: true)
  yaml = {} if yaml.nil?
  return [:ok, yaml] if yaml.is_a?(Hash)

  [:error, "front matter root must be a mapping"]
rescue Psych::Exception => e
  [:error, "YAML parse error: #{e.message}"]
end

def blank_string?(value)
  value.is_a?(String) && value.strip.empty?
end

def valid_datetime?(value)
  return true if value.is_a?(Time) || value.is_a?(Date) || value.is_a?(DateTime)
  return false unless value.is_a?(String) && !value.strip.empty?

  Time.parse(value)
  true
rescue ArgumentError
  false
end

def valid_http_url?(value)
  return false unless value.is_a?(String) && !value.strip.empty?

  uri = URI.parse(value)
  %w[http https].include?(uri.scheme) && !uri.host.to_s.empty?
rescue URI::InvalidURIError
  false
end

def control_character_offsets(path)
  src = File.read(path, mode: "r:UTF-8")
  offsets = []

  src.each_codepoint.with_index do |codepoint, index|
    next if ALLOWED_CONTROL_CODEPOINTS.include?(codepoint)

    offsets << [index, codepoint] if codepoint < 32 || codepoint == 127
  end

  offsets
end

errors = []
warnings = []
url_owners = {}
stats = {
  posts: 0,
  link_posts: 0,
  formatted_posts: 0
}

Dir.glob(UNBUNDLED_POST_GLOB).sort.each do |path|
  errors << "#{rel(path)}: posts must use `content/posts/<entry_id>/index.md`; remove or move this top-level Markdown file"
end

post_paths = Dir.glob(POST_GLOB).sort

if post_paths.empty?
  warn "No post files matched: #{POST_GLOB}"
  exit 1
end

post_paths.each do |path|
  stats[:posts] += 1
  status, data_or_error = parse_front_matter(path)
  if status == :error
    errors << "#{rel(path)}: #{data_or_error}"
    next
  end

  fm = data_or_error
  format_values = fm["formats"].is_a?(Array) ? fm["formats"].map(&:to_s) : []
  entry_id = File.basename(File.dirname(path))

  unless ENTRY_ID_RE.match?(entry_id)
    errors << "#{rel(path)}: folder name `#{entry_id}` should match `YYYYMMDD-NNNN`"
  end

  control_chars = control_character_offsets(path)
  unless control_chars.empty?
    preview = control_chars.first(5).map { |index, codepoint| "char #{index} U+%04X" % codepoint }.join(", ")
    warnings << "#{rel(path)}: contains control character(s): #{preview}"
  end

  REQUIRED_KEYS.each do |key|
    errors << "#{rel(path)}: missing required field `#{key}`" unless fm.key?(key)
  end

  if fm.key?("title")
    unless fm["title"].is_a?(String) && !fm["title"].strip.empty?
      errors << "#{rel(path)}: `title` must be a non-empty string"
    end
  end

  if fm.key?("slug")
    unless fm["slug"].is_a?(String) && !fm["slug"].strip.empty?
      errors << "#{rel(path)}: `slug` must be a non-empty string"
    end
  end

  if fm["slug"].is_a?(String) && !fm["slug"].strip.empty?
    errors << "#{rel(path)}: `slug` may contain only lowercase letters, digits and hyphens" unless SLUG_RE.match?(fm["slug"])

    errors << "#{rel(path)}: `slug` cannot be `page`; `/posts/page/` is used by pagination" if fm["slug"] == "page"

    url = "/posts/#{fm["slug"]}/"
    errors << "#{rel(path)}: URL `#{url}` is already used by #{url_owners[url]}" if url_owners.key?(url)
    url_owners[url] ||= rel(path)
  end

  if fm.key?("date") && !valid_datetime?(fm["date"])
    errors << "#{rel(path)}: `date` must be a valid datetime"
  end

  if fm.key?("updated") && !fm["updated"].nil? && !blank_string?(fm["updated"]) && !valid_datetime?(fm["updated"])
    errors << "#{rel(path)}: `updated` must be a valid datetime when provided"
  end

  if fm.key?("draft") && fm["draft"] != false
    errors << "#{rel(path)}: `draft` must be `false`; drafts stay outside the repository (ADR 006)"
  end

  if fm.key?("categories")
    categories = fm["categories"]
    if !categories.is_a?(Array)
      errors << "#{rel(path)}: `categories` must be an array"
    else
      errors << "#{rel(path)}: `categories` must contain exactly one item" unless categories.length == 1
      invalid = categories.reject { |c| ALLOWED_CATEGORIES.include?(c.to_s) }
      unless invalid.empty?
        errors << "#{rel(path)}: invalid category #{invalid.inspect} (allowed: #{ALLOWED_CATEGORIES.join(', ')})"
      end
    end
  end

  if fm.key?("formats")
    stats[:formatted_posts] += 1
    formats = fm["formats"]
    if !formats.is_a?(Array)
      errors << "#{rel(path)}: `formats` must be an array"
    else
      errors << "#{rel(path)}: `formats` must contain exactly one item" unless formats.length == 1
      invalid = formats.reject { |f| ALLOWED_FORMATS.include?(f.to_s) }
      unless invalid.empty?
        errors << "#{rel(path)}: invalid format #{invalid.inspect} (allowed: #{ALLOWED_FORMATS.join(', ')})"
      end

      if format_values.include?("link")
        stats[:link_posts] += 1
        unless valid_http_url?(fm["external_url"])
          errors << "#{rel(path)}: `external_url` is required for `formats: [\\\"link\\\"]` and must be a valid http/https URL"
        end
      end
    end
  end

  if fm.key?("external_url") && !format_values.include?("link")
    warnings << "#{rel(path)}: `external_url` is present without `formats: [\"link\"]`; confirm whether this is a source reference or a link-format post"
  end

  if fm.key?("tags") && !fm["tags"].is_a?(Array)
    errors << "#{rel(path)}: `tags` must be an array when provided"
  end

  if fm["tags"].is_a?(Array)
    unknown = fm["tags"].reject { |t| KNOWN_TAG_SLUGS.include?(t.to_s) }
    unless unknown.empty?
      message = "#{rel(path)}: unknown tag #{unknown.inspect} (use a slug registered in scripts/tag-map.json)"
      errors << message
    end
  end

  if fm.key?("summary") && !fm["summary"].nil? && !fm["summary"].is_a?(String)
    errors << "#{rel(path)}: `summary` must be a string when provided"
  end

  if fm.key?("subtitle") && !fm["subtitle"].nil? && !fm["subtitle"].is_a?(String)
    errors << "#{rel(path)}: `subtitle` must be a string when provided"
  end

  if fm["subtitle"].is_a?(String) && !fm["subtitle"].strip.empty? &&
     fm["summary"].is_a?(String) && !fm["summary"].strip.empty?
    errors << "#{rel(path)}: `subtitle` and `summary` cannot be used together (ADR 007)"
  end

  warnings << "#{rel(path)}: `url` is discouraged by spec; prefer `slug` + permalinks policy" if fm.key?("url")
end

video_total = 0
Dir.glob(VIDEO_GLOB, File::FNM_CASEFOLD).sort.each do |path|
  size = File.size(path)
  video_total += size
  unless path.end_with?(".mp4")
    errors << "#{rel(path)}: only .mp4 videos are allowed; convert with scripts/prepare_video.py (ADR 010)"
  end
  if size > VIDEO_MAX_BYTES
    errors << "#{rel(path)}: video is #{(size / 1e6).round(1)}MB; the limit is #{VIDEO_MAX_BYTES / 1_000_000}MB (ADR 010)"
  end
end
if video_total > VIDEO_TOTAL_MAX_BYTES
  errors << "videos total #{(video_total / 1e6).round(1)}MB; the site limit is #{VIDEO_TOTAL_MAX_BYTES / 1_000_000}MB (ADR 010)"
end

if errors.empty?
  puts "Content validation passed."
  puts "Checked #{stats[:posts]} posts (formats: #{stats[:formatted_posts]}, link: #{stats[:link_posts]})."
  unless warnings.empty?
    puts
    puts "Warnings (#{warnings.length}):"
    warnings.each { |line| puts "  - #{line}" }
  end
  exit 0
end

puts "Content validation failed."
puts "Checked #{stats[:posts]} posts. Found #{errors.length} error(s)."
puts
errors.each { |line| puts "- #{line}" }

unless warnings.empty?
  puts
  puts "Warnings (#{warnings.length}):"
  warnings.each { |line| puts "  - #{line}" }
end

exit 1
