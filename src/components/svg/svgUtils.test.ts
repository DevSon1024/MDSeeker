import { describe, it, expect } from "vitest";
import { parseAndSanitizeSvg } from "./svgUtils";

describe("parseAndSanitizeSvg", () => {
  it("parses valid SVG and extracts viewBox, width, height, and elementCount", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><rect width="50" height="50"/><circle cx="50" cy="50" r="20"/></svg>';
    const result = parseAndSanitizeSvg(svg);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.metadata.viewBox).toBe("0 0 100 100");
      expect(result.metadata.width).toBe("100");
      expect(result.metadata.height).toBe("100");
      expect(result.metadata.elementCount).toBe(3); // svg + rect + circle
      expect(result.sanitizedSvg).toContain('xmlns="http://www.w3.org/2000/svg"');
    }
  });

  it("injects xmlns attribute when missing on valid <svg>", () => {
    const svg = '<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>';
    const result = parseAndSanitizeSvg(svg);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.sanitizedSvg).toContain('xmlns="http://www.w3.org/2000/svg"');
    }
  });

  it("strips <script>, event handlers, and javascript: URLs", () => {
    const dirtySvg =
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert("xss")</script><a href="javascript:alert(2)"><rect width="10" height="10" onclick="evil()"/></a></svg>';
    const result = parseAndSanitizeSvg(dirtySvg);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.sanitizedSvg).not.toContain("<script");
      expect(result.sanitizedSvg).not.toContain("onload");
      expect(result.sanitizedSvg).not.toContain("onclick");
      expect(result.sanitizedSvg).not.toContain("javascript:");
    }
  });

  it("returns an error without throwing on malformed XML or missing <svg> root", () => {
    const malformed = "<svg><rect></svg>";
    const res1 = parseAndSanitizeSvg(malformed);
    expect(res1.ok).toBe(false);
    if (!res1.ok) {
      expect(res1.error.length).toBeGreaterThan(0);
    }

    const nonSvg = "<div>hello</div>";
    const res2 = parseAndSanitizeSvg(nonSvg);
    expect(res2.ok).toBe(false);
    if (!res2.ok) {
      expect(res2.error).toContain("Missing root <svg> element");
    }

    const empty = parseAndSanitizeSvg("   ");
    expect(empty.ok).toBe(false);
  });
});
