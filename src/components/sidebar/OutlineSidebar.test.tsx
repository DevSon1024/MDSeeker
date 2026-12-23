import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { OutlineSidebar } from "./OutlineSidebar";
import { useUIStore } from "@/stores/uiStore";
import { useDocumentStore } from "@/stores/documentStore";
import { MarkdownDocument } from "@/types/markdown";

describe("OutlineSidebar component", () => {
  const sampleDocWithHeadings: MarkdownDocument = {
    blocks: [
      {
        type: "heading",
        level: 1,
        id: "project-overview",
        content: [{ type: "text", value: "Project Overview" }],
      },
      {
        type: "paragraph",
        content: [{ type: "text", value: "Some introductory text." }],
      },
      {
        type: "heading",
        level: 2,
        id: "architecture-details",
        content: [{ type: "text", value: "Architecture Details" }],
      },
      {
        type: "heading",
        level: 3,
        id: "data-flow",
        content: [{ type: "text", value: "Data Flow" }],
      },
    ],
    metadata: {
      title: "Project Overview",
      wordCount: 10,
      characterCount: 60,
      readingTimeMinutes: 0.1,
      frontmatter: null,
      hasTables: false,
      hasCodeBlocks: false,
      hasMath: false,
      hasMermaid: false,
      hasTaskLists: false,
      headingsCount: 3,
    },
    parserVersion: "pulldown-cmark-0.13",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useUIStore.setState({ isSidebarOpen: true });
    useDocumentStore.setState({
      parsedDocument: null,
      document: null,
      documents: [],
      activeDocumentId: null,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders empty state placeholder when no headings exist", () => {
    render(<OutlineSidebar />);
    expect(screen.getByText("No Outline Available")).toBeDefined();
    expect(
      screen.getByText(
        "Document headings (# H1, ## H2) will appear here once an open document with headings is active."
      )
    ).toBeDefined();
  });

  it("renders hierarchical list of headings from parsed document", () => {
    useDocumentStore.setState({ parsedDocument: sampleDocWithHeadings });

    render(<OutlineSidebar />);
    expect(screen.getByText("Project Overview")).toBeDefined();
    expect(screen.getByText("Architecture Details")).toBeDefined();
    expect(screen.getByText("Data Flow")).toBeDefined();
  });

  it("handles clicking a heading item and attempts to scroll into view", () => {
    useDocumentStore.setState({ parsedDocument: sampleDocWithHeadings });

    const scrollIntoViewMock = vi.fn();
    const headingElement = document.createElement("div");
    headingElement.id = "architecture-details";
    headingElement.scrollIntoView = scrollIntoViewMock;
    document.body.appendChild(headingElement);

    render(<OutlineSidebar />);

    const item = screen.getByText("Architecture Details");
    fireEvent.click(item);

    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });

    document.body.removeChild(headingElement);
  });

  it("closes the sidebar when close button is clicked", () => {
    render(<OutlineSidebar />);
    const closeBtn = screen.getByLabelText("Close outline sidebar");
    fireEvent.click(closeBtn);

    expect(useUIStore.getState().isSidebarOpen).toBe(false);
  });

  it("immediately activates clicked heading and ignores intermediate scroll events during programmatic scroll", () => {
    vi.useFakeTimers();
    try {
      useDocumentStore.setState({ parsedDocument: sampleDocWithHeadings });

      const container = document.createElement("div");
      container.setAttribute("aria-label", "Markdown document content");
      Object.defineProperty(container, "scrollHeight", { value: 2000, configurable: true });
      Object.defineProperty(container, "clientHeight", { value: 500, configurable: true });
      container.scrollTop = 0;
      container.getBoundingClientRect = () =>
        ({ top: 100, bottom: 600, left: 0, right: 800, width: 800, height: 500 } as DOMRect);

      const scrollToMock = vi.fn();
      container.scrollTo = scrollToMock;

      const h1 = document.createElement("h1");
      h1.id = "project-overview";
      h1.getBoundingClientRect = () =>
        ({ top: 124, bottom: 154, left: 0, right: 800, width: 800, height: 30 } as DOMRect);

      const h2 = document.createElement("h2");
      h2.id = "architecture-details";
      h2.getBoundingClientRect = () =>
        ({ top: 500, bottom: 530, left: 0, right: 800, width: 800, height: 30 } as DOMRect);

      const h3 = document.createElement("h3");
      h3.id = "data-flow";
      h3.getBoundingClientRect = () =>
        ({ top: 900, bottom: 930, left: 0, right: 800, width: 800, height: 30 } as DOMRect);

      container.append(h1, h2, h3);
      document.body.appendChild(container);

      render(<OutlineSidebar />);

      const topic3Btn = screen.getByText("Data Flow").closest("button")!;
      const topic2Btn = screen.getByText("Architecture Details").closest("button")!;

      fireEvent.click(topic3Btn);

      // Immediately active on first click
      expect(topic3Btn.className).toContain("font-semibold");
      expect(scrollToMock).toHaveBeenCalledWith({ top: 776, behavior: "smooth" });

      // Simulate intermediate scroll positions passing Topic 2 while smooth-scrolling
      h1.getBoundingClientRect = () =>
        ({ top: -200, bottom: -170, left: 0, right: 800, width: 800, height: 30 } as DOMRect);
      h2.getBoundingClientRect = () =>
        ({ top: 120, bottom: 150, left: 0, right: 800, width: 800, height: 30 } as DOMRect);
      h3.getBoundingClientRect = () =>
        ({ top: 520, bottom: 550, left: 0, right: 800, width: 800, height: 30 } as DOMRect);

      fireEvent.scroll(container);
      act(() => {
        vi.advanceTimersByTime(16);
      });

      // Topic 3 must remain active and not revert to Topic 2
      expect(topic3Btn.className).toContain("font-semibold");
      expect(topic2Btn.className).not.toContain("font-semibold");

      document.body.removeChild(container);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a clamped bottom heading active until manual scrolling occurs", () => {
    vi.useFakeTimers();
    try {
      useDocumentStore.setState({ parsedDocument: sampleDocWithHeadings });

      const container = document.createElement("div");
      container.setAttribute("aria-label", "Split reading pane");
      Object.defineProperty(container, "scrollHeight", { value: 1000, configurable: true });
      Object.defineProperty(container, "clientHeight", { value: 500, configurable: true });
      container.scrollTop = 0;
      container.getBoundingClientRect = () =>
        ({ top: 100, bottom: 600, left: 0, right: 800, width: 800, height: 500 } as DOMRect);
      container.scrollTo = vi.fn();

      // At max scroll (500), Topic 2 is near top (relativeTop=10), Topic 3 is below threshold (relativeTop=300)
      const h1 = document.createElement("h1");
      h1.id = "project-overview";
      h1.getBoundingClientRect = () =>
        ({ top: -300, bottom: -270, left: 0, right: 800, width: 800, height: 30 } as DOMRect);

      const h2 = document.createElement("h2");
      h2.id = "architecture-details";
      h2.getBoundingClientRect = () =>
        ({ top: 110, bottom: 140, left: 0, right: 800, width: 800, height: 30 } as DOMRect);

      const h3 = document.createElement("h3");
      h3.id = "data-flow";
      // rawTarget = (900 - 100) + 0 - 24 = 776 > maxScroll (500) -> clamped!
      h3.getBoundingClientRect = () =>
        ({ top: 900, bottom: 930, left: 0, right: 800, width: 800, height: 30 } as DOMRect);

      container.append(h1, h2, h3);
      document.body.appendChild(container);

      render(<OutlineSidebar />);

      const topic3Btn = screen.getByText("Data Flow").closest("button")!;
      const topic2Btn = screen.getByText("Architecture Details").closest("button")!;

      fireEvent.click(topic3Btn);
      expect(topic3Btn.className).toContain("font-semibold");

      // After scrollend and timer expiry, Topic 3 remains pinned because scroll was clamped
      h3.getBoundingClientRect = () =>
        ({ top: 400, bottom: 430, left: 0, right: 800, width: 800, height: 30 } as DOMRect);
      fireEvent(container, new Event("scrollend"));
      act(() => {
        vi.advanceTimersByTime(600);
      });
      fireEvent.scroll(container);
      act(() => {
        vi.advanceTimersByTime(16);
      });

      expect(topic3Btn.className).toContain("font-semibold");

      // Manual wheel scroll releases clamped pin and resumes normal scroll-spy
      fireEvent.wheel(container);
      fireEvent.scroll(container);
      act(() => {
        vi.advanceTimersByTime(32);
      });

      expect(topic2Btn.className).toContain("font-semibold");
      expect(topic3Btn.className).not.toContain("font-semibold");

      document.body.removeChild(container);
    } finally {
      vi.useRealTimers();
    }
  });

  it("updates active outline pill during normal manual scrolling", () => {
    vi.useFakeTimers();
    try {
      useDocumentStore.setState({ parsedDocument: sampleDocWithHeadings });

      const container = document.createElement("div");
      container.setAttribute("aria-label", "Markdown document content");
      container.getBoundingClientRect = () =>
        ({ top: 100, bottom: 600, left: 0, right: 800, width: 800, height: 500 } as DOMRect);

      const h1 = document.createElement("h1");
      h1.id = "project-overview";
      h1.getBoundingClientRect = () =>
        ({ top: -150, bottom: -120, left: 0, right: 800, width: 800, height: 30 } as DOMRect);

      const h2 = document.createElement("h2");
      h2.id = "architecture-details";
      // relativeTop = 120 - 100 = 20 <= 32 (OUTLINE_SCROLL_OFFSET + tolerance)
      h2.getBoundingClientRect = () =>
        ({ top: 120, bottom: 150, left: 0, right: 800, width: 800, height: 30 } as DOMRect);

      const h3 = document.createElement("h3");
      h3.id = "data-flow";
      h3.getBoundingClientRect = () =>
        ({ top: 450, bottom: 480, left: 0, right: 800, width: 800, height: 30 } as DOMRect);

      container.append(h1, h2, h3);
      document.body.appendChild(container);

      render(<OutlineSidebar />);

      fireEvent.scroll(container);
      act(() => {
        vi.advanceTimersByTime(32);
      });

      const topic2Btn = screen.getByText("Architecture Details").closest("button")!;
      expect(topic2Btn.className).toContain("font-semibold");

      document.body.removeChild(container);
    } finally {
      vi.useRealTimers();
    }
  });
});
