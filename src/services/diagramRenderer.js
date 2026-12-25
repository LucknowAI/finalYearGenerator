// The only module that imports mermaid. Loaded lazily, so mermaid stays out
// of the main bundle. Tests must jest.mock() this module.
let ready = null;

const loadMermaid = () => {
  if (!ready) {
    ready = import("mermaid").then(({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "default",
        // SVG text labels (no foreignObject), so the PNG canvas is not tainted
        flowchart: { htmlLabels: false },
      });
      return mermaid;
    });
  }
  return ready;
};

/** { ok: true, svg } or { ok: false, error }. Never throws. */
export const renderDiagram = async (id, code) => {
  try {
    const mermaid = await loadMermaid();
    const { svg } = await mermaid.render(id, code);
    return { ok: true, svg };
  } catch (e) {
    document.querySelectorAll(`#d${id}, #${id}`).forEach((el) => el.remove()); // mermaid leaves an error node behind
    return { ok: false, error: (e && e.message) || "Could not draw this diagram." };
  }
};

/** Rasterise an SVG string to a PNG blob on a white background. */
export const svgToPngBlob = (svgString, scale = 2) =>
  new Promise((resolve, reject) => {
    const doc = new DOMParser().parseFromString(svgString, "image/svg+xml");
    const svg = doc.documentElement;
    const vb = (svg.getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
    const width = vb.length === 4 && vb[2] ? vb[2] : parseFloat(svg.getAttribute("width")) || 800;
    const height = vb.length === 4 && vb[3] ? vb[3] : parseFloat(svg.getAttribute("height")) || 600;
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml;charset=utf-8" }));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(width * scale);
      canvas.height = Math.ceil(height * scale);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("PNG export failed"))), "image/png");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("PNG export failed"));
    };
    img.src = url;
  });
