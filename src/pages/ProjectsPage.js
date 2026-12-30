import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LuDownload, LuTrash2, LuUpload } from "react-icons/lu";
import {
  buildProgress, deleteProject, exportProjects, importProjects, isBuildUnlocked, learningProgress, listProjects,
} from "../services/projects";
import { isTeamEnabled } from "../services/supabase";
import TeamList from "../components/team/TeamList";
import { primaryBtn, secondaryBtn } from "./ResultPage";

const downloadBackup = () => {
  const url = URL.createObjectURL(new Blob([exportProjects()], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `fyg-projects-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
};

/** One progress column of the index. The label shows on small screens, where there is no header row. */
const Progress = ({ label, percent }) => (
  <span className="min-w-0 flex-1 text-sm text-muted-foreground sm:flex-none">
    <span className="sm:sr-only">{label} </span>
    <span className="tabular-nums text-foreground">{percent}%</span>
    <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
      <span className="block h-full bg-primary" style={{ width: `${percent}%` }} />
    </span>
  </span>
);

const COLUMNS = "sm:grid sm:grid-cols-[minmax(0,1fr)_7rem_7rem] sm:items-center sm:gap-6";

/** All projects the student has started, as the index page of the register. */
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
    <div>
      <h1 className="mb-2 text-3xl font-bold text-heading sm:text-4xl">My projects</h1>
      <p className="mb-5 max-w-[72ch] text-sm text-muted-foreground">
        Projects you started, with your learning and build progress.{" "}
        {isTeamEnabled()
          ? "They are saved in this browser, and team projects are also saved online. Download a backup before clearing your browser or switching laptops."
          : "Saved in this browser only, so download a backup before clearing your browser or switching laptops."}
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
        <div className="border-t border-border pt-6">
          <p className="mb-1 font-display text-xl font-semibold text-heading">No projects started yet</p>
          <p className="mb-6 text-sm text-muted-foreground">
            Generate ideas, then press “Start this project” on the one you like.
          </p>
          <Link to="/form" className={primaryBtn}>Generate ideas</Link>
        </div>
      ) : (
        <>
          <div aria-hidden="true" className="relative hidden border-b-2 border-border pb-2 text-sm font-semibold text-muted-foreground sm:flex">
            <span className="in-margin">No.</span>
            <div className={`flex-1 ${COLUMNS}`}><span>Project</span><span>Learning</span><span>Build</span></div>
            <span className="w-[4.5rem]" />
          </div>
          <ul className="border-t border-border sm:border-t-0">
            {projects.map((project, i) => (
              <li key={project.id} className="index-row flex items-center">
                <span aria-hidden="true" className="in-margin top-4 text-lg leading-7">{i + 1}</span>
                <Link to={`/project/${project.id}`} className={`block min-h-[72px] min-w-0 flex-1 py-4 ${COLUMNS}`}>
                  <span className="block min-w-0">
                    <span className="block font-display text-lg font-semibold leading-7 text-heading">{project.title}</span>
                    <span className="block text-sm text-muted-foreground">{isBuildUnlocked(project) ? "Building" : "Learning"}{project.teamId && isTeamEnabled() && " with a team"}</span>
                  </span>
                  <span className="mt-2 flex gap-6 sm:contents">
                    <Progress label="Learning" percent={learningProgress(project).percent} />
                    <Progress label="Build" percent={buildProgress(project).percent} />
                  </span>
                </Link>
                <span className="flex shrink-0 justify-end pl-2 sm:w-[4.5rem]">
                  <button
                    type="button"
                    onClick={() => handleDelete(project.id)}
                    onBlur={() => setConfirmId(null)}
                    aria-label={confirmId === project.id ? `Confirm delete ${project.title}` : `Delete ${project.title}`}
                    className={`grid h-11 place-items-center rounded-xl text-sm font-semibold transition-colors duration-150 ${
                      confirmId === project.id
                        ? "bg-destructive px-2 text-white dark:text-background"
                        : "w-11 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    }`}
                  >
                    {confirmId === project.id ? "Delete?" : <LuTrash2 aria-hidden="true" className="h-5 w-5" />}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <TeamList />
    </div>
  );
};

export default ProjectsPage;
