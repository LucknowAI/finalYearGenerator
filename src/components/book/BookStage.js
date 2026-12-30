import React, { useEffect, useMemo, useRef, useState } from "react";
import { Outlet, useLocation, useOutletContext } from "react-router-dom";
import useTheme from "../../hooks/useTheme";
import RegisterLabel from "../form/RegisterLabel";
import "./BookStage.css";

const STILL = "(prefers-reduced-motion: reduce), (max-height: 480px)";
const stillQuery = () => (typeof window.matchMedia === "function" ? window.matchMedia(STILL) : null);

/** True for visitors who asked for less motion, and in a window too low for the pinned story. */
const useStill = () => {
  const [still, setStill] = useState(() => Boolean((stillQuery() || {}).matches));
  useEffect(() => {
    const query = stillQuery();
    if (!query) return undefined;
    const read = () => setStill(query.matches);
    query.addEventListener("change", read);
    return () => query.removeEventListener("change", read);
  }, []);
  return still;
};

/** The 3D code is about as big as the rest of the site, so data saver goes without it. */
const cannotDraw = () =>
  typeof window.WebGL2RenderingContext === "undefined" || Boolean(navigator.connection && navigator.connection.saveData);

/**
 * The 3D project book behind the landing and login pages. It is a layout route,
 * so the same book stays and glides to its new place when one page follows the
 * other. Pages say what it should do with useBook().
 */
const BookStage = () => {
  const { pathname } = useLocation();
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const isStill = useStill();
  const [flat, setFlat] = useState(cannotDraw);
  const hostRef = useRef(null);
  const sceneRef = useRef(null);
  const latest = useRef({ wanted: {} });
  latest.current.dark = isDark;
  latest.current.still = isStill;

  useEffect(() => {
    if (flat) return undefined;
    let gone = false;
    import("./bookScene")
      .then(({ createBookScene }) => (gone ? null : createBookScene(hostRef.current, latest.current)))
      .then((scene) => {
        if (!scene) return;
        if (gone) {
          scene.dispose();
          return;
        }
        sceneRef.current = scene;
        scene.setDark(latest.current.dark);
        scene.setStill(latest.current.still);
        scene.show(latest.current.wanted);
      })
      .catch(() => { if (!gone) setFlat(true); });
    return () => {
      gone = true;
      if (sceneRef.current) sceneRef.current.dispose();
      sceneRef.current = null;
    };
  }, [flat]);

  useEffect(() => { if (sceneRef.current) sceneRef.current.setDark(isDark); }, [isDark]);
  useEffect(() => { if (sceneRef.current) sceneRef.current.setStill(isStill); }, [isStill]);

  const still = isStill || flat;
  const book = useMemo(() => ({
    flat,
    still,
    show: (wanted) => {
      latest.current.wanted = wanted;
      if (sceneRef.current) sceneRef.current.show(wanted);
    },
  }), [flat, still]);

  return (
    <div className="book-stage" data-page={pathname === "/login" ? "login" : "landing"} data-still={still}>
      <div className="book-stage__rail">
        <div ref={hostRef} aria-hidden="true" className="book-stage__view" />
      </div>
      <Outlet context={book} />
    </div>
  );
};

/**
 * { show, still, flat }. show({ slot, page, ajar, project, name }) says where
 * the book lies, which page is open and what is written on its cover. `still`
 * means the book rests, `flat` that there is no 3D at all.
 */
export const useBook = () => useOutletContext();

/** The book opens a little when someone reaches for a control: [reaching, props for the control]. */
export const useReach = () => {
  const [reaching, setReaching] = useState(false);
  const [on, off] = [() => setReaching(true), () => setReaching(false)];
  return [reaching, { onPointerEnter: on, onPointerLeave: off, onFocus: on, onBlur: off }];
};

/** The space the book fills. With no 3D, it holds the flat book instead. */
export const BookSlot = React.forwardRef(({ className = "", name }, ref) => {
  const { flat } = useBook();
  return (
    <div ref={ref} className={`book-slot ${className}`}>
      {flat && <RegisterLabel name={name} />}
    </div>
  );
});

export default BookStage;
