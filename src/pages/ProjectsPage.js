import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LuChevronRight, LuDownload, LuFolderKanban, LuRocket, LuTrash2, LuUpload } from "react-icons/lu";
import {
  buildProgress, deleteProject, exportProjects, importProjects, isBuildUnlocked, learningProgress, listProjects,
} from "../services/projects";
import { primaryBtn, secondaryBtn } from "./ResultPage";

const downloadBackup = () => {
  const url = URL.createObjectURL(new Blob([exportProjects()], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `fyg-projects-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
};

/** All projects the student has started, with their progress. */
const ProjectsPage = () => {
  const [projects, setProjects] = useState(listProjects);
  const [confirmId, setConfirmId] = useState(null);
  const [notice, setNotice] = useState(null); // { ok, text } after an import
  const fileRef = useRef(null);

  const handleImport = async (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = ""; // let the same file be picked again
    if (!file) return;
    const result = importProjects(await file.text());
    if (result.ok) {
      setProjects(listProjects());
      const replaced = result.replaced ? ` (${result.replaced} updated)` : "";
      setNotice({ ok: true, text: `Imported ${result.imported} project${result.imported === 1 ? "" : "s"}${replaced}.` });
    } else {
      setNotice({ ok: false, text: result.error });
    }
  };

  const handleDelete = (id) => {
    if (confirmId !== id) {
      setConfirmId(id);
      return;
    }
    deleteProject(id);
    setProjects(listProjects());
    setConfirmId(null);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
      <h1 className="mb-1 flex items-center gap-3 text-3xl font-extrabold tracking-tight text-heading">
        <LuFolderKanban aria-hidden="true" className="h-8 w-8 text-primary dark:text-heading" />
        My projects
      </h1>
      <p className="mb-4 text-sm text-muted-foreground">
        Projects you started, with your learning and build progress. Saved in this browser only, so download a backup
        before clearing your browser or switching laptops.
      </p>

      <div className="mb-6 flex flex-wrap gap-2">
        <button type="button" className={secondaryBtn} onClick={downloadBackup} disabled={projects.length === 0}>
          <LuDownload aria-hidden="true" className="h-4 w-4" /> Download backup
        </button>
        <button type="button" className={secondaryBtn} onClick={() => fileRef.current && fileRef.current.click()}>
          <LuUpload aria-hidden="true" className="h-4 w-4" /> Import backup
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Choose a project backup file"
          onChange={handleImport}
        />
      </div>

      {notice && (
        <p role={notice.ok ? "status" : "alert"} className={`mb-4 text-sm font-medium ${notice.ok ? "text-success" : "text-destructive"}`}>
          {notice.text}
        </p>
      )}

      {projects.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center">
          <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-muted text-muted-foreground">
            <LuRocket aria-hidden="true" className="h-7 w-7" />
          </span>
          <p className="mb-1 font-semibold text-foreground">No projects started yet</p>
          <p className="mb-6 text-sm text-muted-foreground">
            Generate ideas, then press “Start this project” on the one you like.
          </p>
          <Link to="/" className={primaryBtn}>Generate ideas</Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {projects.map((project) => {
            const learn = learningProgress(project);
            const build = buildProgress(project);
            const stageLabel = isBuildUnlocked(project) ? "Building" : "Learning";
            return (
              <li key={project.id} className="group flex items-center gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm hover:border-primary/50">
                <Link to={`/project/${project.id}`} className="flex min-h-[72px] min-w-0 flex-1 items-center gap-4 rounded-xl px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-semibold text-foreground" title={project.title}>{project.title}</p>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{stageLabel}</span>
                    </div>
                    <div className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2 sm:gap-4">
                      <span>Learning: <span className="tabular-nums">{learn.percent}%</span></span>
                      <span>Build: <span className="tabular-nums">{build.percent}%</span></span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((learn.percent + build.percent) / 2)}%` }} />
                    </div>
                  </div>
                  <LuChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
                </Link>
                <button
                  type="button"
                  onClick={() => handleDelete(project.id)}
                  onBlur={() => setConfirmId(null)}
                  aria-label={confirmId === project.id ? `Confirm delete ${project.title}` : `Delete ${project.title}`}
                  className={`grid h-11 shrink-0 place-items-center rounded-xl px-3 text-sm font-semibold transition-colors duration-150 ${
                    confirmId === project.id ? "bg-destructive text-white" : "w-11 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  }`}
                >
                  {confirmId === project.id ? "Delete?" : <LuTrash2 aria-hidden="true" className="h-5 w-5" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default ProjectsPage;
