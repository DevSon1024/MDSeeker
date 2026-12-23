use pulldown_cmark::{Options, Parser};

use super::errors::ParseError;
use super::options::MarkdownParseOptions;
use super::parser::{extract_metadata, MarkdownAstBuilder};
use super::types::{BlockNode, MarkdownDocument, MdxAttribute};

/// Parses an MDX document into a structured `MarkdownDocument` AST.
///
/// Handles:
/// - Leading YAML frontmatter (`--- ... ---`)
/// - Top-level ESM `import` / `export` statements (outside fenced code blocks)
/// - PascalCase JSX component elements (`<Callout ...>...</Callout>`, `<Badge />`)
///   with recursive Markdown/MDX parsing for inner children
/// - Standard Markdown / GFM / HTML blocks via `pulldown-cmark`
pub fn parse_mdx(input: &str, opts: &MarkdownParseOptions) -> Result<MarkdownDocument, ParseError> {
    let (frontmatter, body) = extract_leading_frontmatter(input);
    let blocks = parse_mdx_blocks(body, opts)?;

    let mut metadata = extract_metadata(&blocks, frontmatter.as_deref());
    metadata.frontmatter = frontmatter;

    Ok(MarkdownDocument {
        blocks,
        metadata,
        parser_version: "pulldown-cmark-0.13+mdx".to_string(),
    })
}

/// Extracts leading YAML frontmatter (`--- ... ---`) if present at the start of the document.
fn extract_leading_frontmatter(input: &str) -> (Option<String>, &str) {
    let trimmed_bom = input.strip_prefix('\u{FEFF}').unwrap_or(input);
    let rest = if let Some(r) = trimmed_bom.strip_prefix("---\r\n") {
        r
    } else if let Some(r) = trimmed_bom.strip_prefix("---\n") {
        r
    } else {
        return (None, input);
    };

    let mut offset = 0usize;
    for line in rest.split_inclusive('\n') {
        let line_no_nl = line.trim_end_matches(['\r', '\n']);
        if line_no_nl == "---" {
            let fm_raw = &rest[..offset];
            let fm_trimmed = fm_raw.trim_end_matches(['\r', '\n']).to_string();
            let after = &rest[offset + line.len()..];
            return (Some(fm_trimmed), after);
        }
        offset += line.len();
    }

    (None, input)
}

fn parse_markdown_chunk(chunk: &str, opts: &MarkdownParseOptions) -> Result<Vec<BlockNode>, ParseError> {
    if chunk.trim().is_empty() {
        return Ok(Vec::new());
    }
    let mut chunk_opts = opts.clone();
    // Frontmatter was already extracted at the top level; avoid treating `---` thematic breaks as metadata.
    chunk_opts.yaml_metadata = false;
    let cmark_opts: Options = (&chunk_opts).into();
    let parser = Parser::new_ext(chunk, cmark_opts);
    let doc = MarkdownAstBuilder::new().build(parser)?;
    Ok(doc.blocks)
}

fn detect_fence_start(trimmed: &str) -> Option<(char, usize)> {
    let first = trimmed.chars().next()?;
    if first != '`' && first != '~' {
        return None;
    }
    let count = trimmed.chars().take_while(|&c| c == first).count();
    if count >= 3 {
        Some((first, count))
    } else {
        None
    }
}

fn is_fence_end(trimmed: &str, fence_char: char, fence_len: usize) -> bool {
    let count = trimmed.chars().take_while(|&c| c == fence_char).count();
    count >= fence_len && trimmed[count..].trim().is_empty()
}

fn is_esm_start(trimmed: &str) -> bool {
    trimmed.starts_with("import ")
        || trimmed.starts_with("export ")
        || trimmed.starts_with("import{")
        || trimmed.starts_with("export{")
}

/// Checks whether a trimmed line starts with a PascalCase JSX opening tag (`<ComponentName...`).
fn parse_jsx_open_tag_name(trimmed: &str) -> Option<String> {
    let after_lt = trimmed.strip_prefix('<')?;
    let mut chars = after_lt.chars();
    let first = chars.next()?;
    if !first.is_ascii_uppercase() {
        return None;
    }
    let mut name = String::new();
    name.push(first);
    for ch in chars {
        if ch.is_ascii_alphanumeric() || ch == '_' || ch == '.' {
            name.push(ch);
        } else if ch.is_whitespace() || ch == '>' || ch == '/' {
            return Some(name);
        } else {
            return None;
        }
    }
    Some(name)
}

/// Parses attributes from the header of a JSX opening tag (between `<Name` and `>` or `/>`).
fn parse_jsx_attributes(attr_src: &str) -> Vec<MdxAttribute> {
    let mut attrs = Vec::new();
    let bytes = attr_src.as_bytes();
    let len = bytes.len();
    let mut i = 0usize;

    while i < len {
        while i < len && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= len {
            break;
        }

        // Handle spread props `{...props}`
        if bytes[i] == b'{' {
            let start = i;
            let mut depth = 0usize;
            while i < len {
                if bytes[i] == b'{' {
                    depth += 1;
                } else if bytes[i] == b'}' {
                    depth = depth.saturating_sub(1);
                    if depth == 0 {
                        i += 1;
                        break;
                    }
                }
                i += 1;
            }
            let raw = attr_src[start..i].trim().to_string();
            if !raw.is_empty() {
                attrs.push(MdxAttribute {
                    name: raw,
                    value: None,
                });
            }
            continue;
        }

        let name_start = i;
        while i < len
            && !bytes[i].is_ascii_whitespace()
            && bytes[i] != b'='
            && bytes[i] != b'>'
            && bytes[i] != b'/'
        {
            i += 1;
        }
        let name = attr_src[name_start..i].trim();
        if name.is_empty() {
            i += 1;
            continue;
        }

        while i < len && bytes[i].is_ascii_whitespace() {
            i += 1;
        }

        if i < len && bytes[i] == b'=' {
            i += 1;
            while i < len && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            if i < len && (bytes[i] == b'"' || bytes[i] == b'\'') {
                let quote = bytes[i];
                i += 1;
                let val_start = i;
                while i < len && bytes[i] != quote {
                    if bytes[i] == b'\\' && i + 1 < len {
                        i += 2;
                    } else {
                        i += 1;
                    }
                }
                let val = attr_src[val_start..i].to_string();
                if i < len {
                    i += 1;
                }
                attrs.push(MdxAttribute {
                    name: name.to_string(),
                    value: Some(val),
                });
            } else if i < len && bytes[i] == b'{' {
                let val_start = i + 1;
                let mut depth = 0usize;
                while i < len {
                    if bytes[i] == b'{' {
                        depth += 1;
                    } else if bytes[i] == b'}' {
                        depth = depth.saturating_sub(1);
                        if depth == 0 {
                            let val = attr_src[val_start..i].trim().to_string();
                            i += 1;
                            attrs.push(MdxAttribute {
                                name: name.to_string(),
                                value: Some(format!("{{{}}}", val)),
                            });
                            break;
                        }
                    }
                    i += 1;
                }
            } else {
                let val_start = i;
                while i < len && !bytes[i].is_ascii_whitespace() {
                    i += 1;
                }
                attrs.push(MdxAttribute {
                    name: name.to_string(),
                    value: Some(attr_src[val_start..i].to_string()),
                });
            }
        } else {
            attrs.push(MdxAttribute {
                name: name.to_string(),
                value: None,
            });
        }
    }

    attrs
}

/// Finds the end index of a JSX opening tag `<Name ...>` or `<Name ... />` inside `text`,
/// respecting quoted strings and `{ ... }` expressions. Returns `(tag_end_byte_idx, is_self_closing)`.
fn find_jsx_tag_end(text: &str) -> Option<(usize, bool)> {
    let bytes = text.as_bytes();
    let len = bytes.len();
    let mut i = 1usize; // skip '<'
    let mut brace_depth = 0usize;
    let mut quote: Option<u8> = None;

    while i < len {
        let b = bytes[i];
        if let Some(q) = quote {
            if b == b'\\' && i + 1 < len {
                i += 2;
                continue;
            }
            if b == q {
                quote = None;
            }
            i += 1;
            continue;
        }

        if b == b'"' || b == b'\'' || b == b'`' {
            quote = Some(b);
            i += 1;
            continue;
        }

        if b == b'{' {
            brace_depth += 1;
            i += 1;
            continue;
        }
        if b == b'}' {
            brace_depth = brace_depth.saturating_sub(1);
            i += 1;
            continue;
        }

        if brace_depth == 0 && b == b'>' {
            let mut prev = i.saturating_sub(1);
            while prev > 0 && bytes[prev].is_ascii_whitespace() {
                prev -= 1;
            }
            let is_self_closing = bytes[prev] == b'/';
            return Some((i + 1, is_self_closing));
        }

        i += 1;
    }

    None
}

fn count_brace_delta(line: &str) -> i32 {
    let mut delta = 0i32;
    let mut quote: Option<char> = None;
    let mut escaped = false;
    for ch in line.chars() {
        if escaped {
            escaped = false;
            continue;
        }
        if let Some(q) = quote {
            if ch == '\\' {
                escaped = true;
            } else if ch == q {
                quote = None;
            }
            continue;
        }
        match ch {
            '"' | '\'' | '`' => quote = Some(ch),
            '{' | '(' => delta += 1,
            '}' | ')' => delta -= 1,
            _ => {}
        }
    }
    delta
}

fn parse_mdx_blocks(body: &str, opts: &MarkdownParseOptions) -> Result<Vec<BlockNode>, ParseError> {
    let mut blocks: Vec<BlockNode> = Vec::new();
    let lines: Vec<&str> = body.split_inclusive('\n').collect();
    let mut idx = 0usize;
    let mut md_buffer = String::new();
    let mut active_fence: Option<(char, usize)> = None;

    while idx < lines.len() {
        let line = lines[idx];
        let trimmed = line.trim();

        // Track fenced code blocks inside Markdown so JSX/ESM inside code fences are untouched.
        if let Some((fc, flen)) = active_fence {
            md_buffer.push_str(line);
            if is_fence_end(trimmed, fc, flen) {
                active_fence = None;
            }
            idx += 1;
            continue;
        }

        if let Some((fc, flen)) = detect_fence_start(trimmed) {
            active_fence = Some((fc, flen));
            md_buffer.push_str(line);
            idx += 1;
            continue;
        }

        // 1. Top-level ESM import / export statement
        if is_esm_start(trimmed) {
            if !md_buffer.trim().is_empty() {
                blocks.extend(parse_markdown_chunk(&md_buffer, opts)?);
            }
            md_buffer.clear();

            let mut esm_code = String::from(line);
            let mut depth = count_brace_delta(line);
            idx += 1;

            while idx < lines.len() && depth > 0 {
                let next_line = lines[idx];
                esm_code.push_str(next_line);
                depth += count_brace_delta(next_line);
                idx += 1;
            }

            blocks.push(BlockNode::MdxEsm {
                code: esm_code.trim_end_matches(['\r', '\n']).to_string(),
            });
            continue;
        }

        // 2. PascalCase JSX element (<Component ...> or <Component ... />)
        if let Some(tag_name) = parse_jsx_open_tag_name(trimmed) {
            // Collect header lines until closing '>' of the opening tag
            let mut tag_header = String::from(trimmed);
            let mut header_end_idx = idx;
            let mut tag_end_info = find_jsx_tag_end(&tag_header);

            while tag_end_info.is_none() && header_end_idx + 1 < lines.len() {
                header_end_idx += 1;
                tag_header.push('\n');
                tag_header.push_str(lines[header_end_idx].trim_end_matches(['\r', '\n']));
                tag_end_info = find_jsx_tag_end(&tag_header);
            }

            if let Some((tag_end_byte, is_self_closing)) = tag_end_info {
                if !md_buffer.trim().is_empty() {
                    blocks.extend(parse_markdown_chunk(&md_buffer, opts)?);
                }
                md_buffer.clear();

                let raw_attr_end = if is_self_closing {
                    let before_gt = &tag_header[..tag_end_byte - 1];
                    before_gt.trim_end().strip_suffix('/').unwrap_or(before_gt).len()
                } else {
                    tag_end_byte - 1
                };
                let attr_slice = tag_header[1 + tag_name.len()..raw_attr_end].trim();
                let attributes = parse_jsx_attributes(attr_slice);
                let trailing_after_open = tag_header[tag_end_byte..].trim();

                if is_self_closing {
                    blocks.push(BlockNode::MdxJsxElement {
                        name: tag_name,
                        attributes,
                        children: Vec::new(),
                        is_self_closing: true,
                    });
                    idx = header_end_idx + 1;
                    if !trailing_after_open.is_empty() {
                        md_buffer.push_str(trailing_after_open);
                        md_buffer.push('\n');
                    }
                    continue;
                }

                // Multi-line or inline-closed wrapper JSX component: find matching </TagName>
                let close_needle = format!("</{}>", tag_name);
                let open_prefix = format!("<{}", tag_name);
                let mut inner_body = String::new();
                let mut nest_depth = 1usize;
                let mut scan_idx = header_end_idx + 1;
                let mut inner_fence: Option<(char, usize)> = None;

                // Handle single-line `<Callout>hello</Callout>`
                if let Some(close_pos) = trailing_after_open.find(&close_needle) {
                    let inline_inner = trailing_after_open[..close_pos].trim();
                    let children = if inline_inner.is_empty() {
                        Vec::new()
                    } else {
                        parse_mdx_blocks(inline_inner, opts)?
                    };
                    blocks.push(BlockNode::MdxJsxElement {
                        name: tag_name,
                        attributes,
                        children,
                        is_self_closing: false,
                    });
                    idx = header_end_idx + 1;
                    continue;
                } else if !trailing_after_open.is_empty() {
                    inner_body.push_str(trailing_after_open);
                    inner_body.push('\n');
                }

                while scan_idx < lines.len() {
                    let inner_line = lines[scan_idx];
                    let inner_trimmed = inner_line.trim();

                    if let Some((fc, flen)) = inner_fence {
                        inner_body.push_str(inner_line);
                        if is_fence_end(inner_trimmed, fc, flen) {
                            inner_fence = None;
                        }
                        scan_idx += 1;
                        continue;
                    }

                    if let Some((fc, flen)) = detect_fence_start(inner_trimmed) {
                        inner_fence = Some((fc, flen));
                        inner_body.push_str(inner_line);
                        scan_idx += 1;
                        continue;
                    }

                    if inner_trimmed.starts_with(&open_prefix)
                        && parse_jsx_open_tag_name(inner_trimmed).as_deref() == Some(&tag_name)
                        && !inner_trimmed.ends_with("/>")
                    {
                        nest_depth += 1;
                    }

                    if inner_trimmed == close_needle || inner_trimmed.starts_with(&close_needle) {
                        nest_depth = nest_depth.saturating_sub(1);
                        if nest_depth == 0 {
                            scan_idx += 1;
                            break;
                        }
                    }

                    inner_body.push_str(inner_line);
                    scan_idx += 1;
                }

                let children = parse_mdx_blocks(&inner_body, opts)?;
                blocks.push(BlockNode::MdxJsxElement {
                    name: tag_name,
                    attributes,
                    children,
                    is_self_closing: false,
                });
                idx = scan_idx;
                continue;
            }
        }

        md_buffer.push_str(line);
        idx += 1;
    }

    if !md_buffer.trim().is_empty() {
        blocks.extend(parse_markdown_chunk(&md_buffer, opts)?);
    }

    Ok(blocks)
}
