import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { SvgPreview } from "./SvgPreview";

describe("SvgPreview", () => {
  let createObjectURLSpy: ReturnType<typeof vi.spyOn>;
  let revokeObjectURLSpy: ReturnType<typeof vi.spyOn>;
  let urlCounter = 0;

  beforeEach(() => {
    urlCounter = 0;
    createObjectURLSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockImplementation(() => `blob:mock-svg-${++urlCounter}`);
    revokeObjectURLSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const validSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="24"/></svg>';

  it("renders sanitized SVG inside an isolated blob: <img> and displays metadata", () => {
    render(<SvgPreview rawContent={validSvg} />);

    const img = screen.getByAltText("SVG Preview") as HTMLImageElement;
    expect(img.src).toBe("blob:mock-svg-1");
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Valid SVG")).toBeDefined();
    expect(screen.getByText("viewBox: 0 0 64 64")).toBeDefined();
    expect(screen.getByText("2 elements")).toBeDefined();
  });

  it("revokes previous Blob URLs on unmount and updates", () => {
    const { rerender, unmount } = render(<SvgPreview rawContent={validSvg} />);
    expect(revokeObjectURLSpy).not.toHaveBeenCalled();

    rerender(
      <SvgPreview rawContent='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="10" height="10"/></svg>' />
    );
    expect(revokeObjectURLSpy).toHaveBeenCalledWith("blob:mock-svg-1");

    unmount();
    expect(revokeObjectURLSpy).toHaveBeenCalledWith("blob:mock-svg-2");
  });

  it("retains last valid SVG dimmed with a non-blocking banner on invalid XML", () => {
    const { rerender } = render(<SvgPreview rawContent={validSvg} />);
    expect((screen.getByAltText("SVG Preview") as HTMLImageElement).src).toBe("blob:mock-svg-1");

    rerender(<SvgPreview rawContent="<svg><broken" />);

    expect(screen.getByRole("alert").textContent).toContain("Invalid SVG XML:");
    expect(screen.getByText("Showing last valid preview")).toBeDefined();
    const img = screen.getByAltText("SVG Preview") as HTMLImageElement;
    expect(img.className).toContain("opacity-60");
  });

  it("supports zoom controls and background switcher", () => {
    render(<SvgPreview rawContent={validSvg} />);

    expect(screen.getByLabelText("Zoom level").textContent).toBe("Fit");

    fireEvent.click(screen.getByLabelText("Reset zoom to 100%"));
    expect(screen.getByLabelText("Zoom level").textContent).toBe("100%");

    fireEvent.click(screen.getByLabelText("Zoom in"));
    expect(screen.getByLabelText("Zoom level").textContent).toBe("125%");

    fireEvent.click(screen.getByLabelText("Zoom out"));
    expect(screen.getByLabelText("Zoom level").textContent).toBe("100%");

    const darkBtn = screen.getByLabelText("Dark background");
    fireEvent.click(darkBtn);
    expect(darkBtn.getAttribute("aria-pressed")).toBe("true");
    const canvas = screen.getByRole("region", { name: "SVG canvas preview" });
    expect(canvas.style.backgroundColor).toBe("#18181b");
  });
});
