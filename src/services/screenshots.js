// Screenshots for the presentation. A few of them would fill localStorage, and then no project could be
// saved, so they live in IndexedDB. Like everything else here, they never leave this browser.

export const MAX_SHOTS = 5;
const MAX_SIDE = 1600; // pixels: sharp on a projector, small in the file

const run = (mode, action) =>
  new Promise((resolve, reject) => {
    const opening = window.indexedDB.open("fyg-screenshots", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("projects");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction("projects", mode);
      const request = action(tx.objectStore("projects"));
      tx.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });

export const loadShots = async (projectId) => {
  try {
    return (await run("readonly", (store) => store.get(projectId))) || [];
  } catch {
    return [];
  }
};

/** false when this browser cannot keep them (some private windows, or no room). */
export const saveShots = async (projectId, shots) => {
  try {
    await run("readwrite", (store) => (shots.length ? store.put(shots, projectId) : store.delete(projectId)));
    return true;
  } catch {
    return false;
  }
};

export const removeShots = (projectId) => saveShots(projectId, []);

/** A picture file as a JPEG fit for a slide. Rejects when the file is not a picture. */
export const readShot = async (file) => {
  const bitmap = await window.createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff"; // JPEG has no see-through parts: without this they turn black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { src: canvas.toDataURL("image/jpeg", 0.88), width: canvas.width, height: canvas.height, caption: "" };
};
