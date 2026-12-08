// Learning resource links. The AI only gives a search query (it often
// invents URLs), so links are built here: official docs for well-known
// technologies, otherwise a YouTube or web search for the query.

// Official documentation / learning pages of common technologies.
const OFFICIAL_DOCS = [
  [/^python$/i, "https://docs.python.org/3/tutorial/"],
  [/pytorch/i, "https://pytorch.org/tutorials/"],
  [/tensorflow|keras/i, "https://www.tensorflow.org/tutorials"],
  [/scikit|sklearn/i, "https://scikit-learn.org/stable/tutorial/index.html"],
  [/pandas/i, "https://pandas.pydata.org/docs/getting_started/index.html"],
  [/numpy/i, "https://numpy.org/learn/"],
  [/opencv/i, "https://docs.opencv.org/4.x/d9/df8/tutorial_root.html"],
  [/hugging\s*face|transformers/i, "https://huggingface.co/learn"],
  [/fastapi/i, "https://fastapi.tiangolo.com/tutorial/"],
  [/flask/i, "https://flask.palletsprojects.com/"],
  [/django/i, "https://docs.djangoproject.com/en/stable/intro/tutorial01/"],
  [/react(?!\s*native)/i, "https://react.dev/learn"],
  [/node(\.js)?$/i, "https://nodejs.org/en/learn"],
  [/javascript|^js$/i, "https://developer.mozilla.org/en-US/docs/Learn/JavaScript"],
  [/html|css/i, "https://developer.mozilla.org/en-US/docs/Learn"],
  [/postgres/i, "https://www.postgresql.org/docs/current/tutorial.html"],
  [/mongodb/i, "https://www.mongodb.com/docs/manual/tutorial/getting-started/"],
  [/^sql$|mysql|sqlite/i, "https://www.sqlite.org/docs.html"],
  [/docker/i, "https://docs.docker.com/get-started/"],
  [/^git$|github/i, "https://docs.github.com/en/get-started"],
  [/kaggle/i, "https://www.kaggle.com/learn"],
  [/java$/i, "https://dev.java/learn/"],
];

export const officialDocsFor = (skill) => {
  const name = (skill || "").trim();
  const hit = OFFICIAL_DOCS.find(([re]) => re.test(name));
  return hit ? hit[1] : null;
};

const RESOURCE_LABELS = {
  docs: "Read docs",
  video: "Watch video",
  course: "Find a free course",
  practice: "Find practice",
};

/** Turn { resource_type, search_query } into a safe { label, href }. */
export const resourceLink = (task, skill) => {
  const type = task && task.resource_type;
  const query = ((task && task.search_query) || `${skill} tutorial`).trim();
  const encoded = encodeURIComponent(query);

  if (type === "video") {
    return { label: RESOURCE_LABELS.video, href: `https://www.youtube.com/results?search_query=${encoded}` };
  }
  if (type === "docs") {
    const docs = officialDocsFor(skill);
    if (docs) return { label: "Official docs", href: docs };
  }
  if (type === "course") {
    return { label: RESOURCE_LABELS.course, href: `https://www.google.com/search?q=${encodeURIComponent(`${query} free course`)}` };
  }
  return { label: RESOURCE_LABELS[type] || "Search", href: `https://www.google.com/search?q=${encoded}` };
};
