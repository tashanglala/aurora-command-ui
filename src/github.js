const API = "https://api.github.com";
const SITE = "https://github.com";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_EVENTS = 300;
const USERNAME = /^(?!.*--)[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i;
const REPOSITORY = /^[a-z0-9-]+\/[a-z0-9_.-]+$/i;

export function githubUsername(value) {
  let user = String(value ?? "").trim().replace(/^@/, "");
  if (/^https:\/\/(?:www\.)?github\.com\//i.test(user)) {
    user = new URL(user).pathname.replace(/^\/|\/$/g, "");
  }
  return USERNAME.test(user) ? user : "";
}

export function isFineGrainedToken(value) {
  return /^github_pat_[a-z0-9_]+$/i.test(value);
}

export function repositoryUrl(name) {
  if (!REPOSITORY.test(name || "") || /\/(?:\.|\.\.)$/.test(name)) return "";
  return `${SITE}/${name}`;
}

function githubLink(value, origin = SITE) {
  try {
    const url = new URL(value);
    return url.origin === origin && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

async function request(path, { token, signal }) {
  const headers = { Accept: "application/vnd.github+json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const timeout = AbortSignal.timeout(12000);
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      method: "GET",
      headers,
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.ok) {
      return { data: await response.json(), more: /rel="next"/.test(response.headers.get("link") || "") };
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Aurora couldn't reach GitHub. Check your internet connection and try again.");
  }
  const status = response.status;
  let message = `GitHub returned an error (${status}). Try again shortly.`;
  if (status === 401) message = "GitHub rejected this token. Check that it is active and try again.";
  if (status === 429 || (status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) {
    message = "GitHub's request limit was reached. Try again later.";
  } else if (status === 403) {
    message = "GitHub denied access. Check your token permissions or try again later.";
  } else if (status === 404) {
    message = "GitHub couldn't find this account or repository. Check the username or token access.";
  }
  throw Object.assign(new Error(message), { status });
}

export async function loadGithubProjects({ username, signal }) {
  const user = githubUsername(username);
  if (!user) throw new Error("Enter a GitHub username or profile URL in Projects & links.");

  const projects = new Map();
  const ownerPrefix = `${user.toLowerCase()}/`;
  for (let page = 1; ; page += 1) {
    const { data, more } = await request(`/users/${user}/repos?type=owner&sort=full_name&per_page=100&page=${page}`, { signal });
    signal?.throwIfAborted();
    if (!Array.isArray(data)) throw new Error("GitHub returned an unreadable repository list. Try importing again.");

    for (const repo of data) {
      if (repo?.private !== false || (repo.visibility && repo.visibility !== "public")) continue;
      const fullName = typeof repo.full_name === "string" ? repo.full_name : "";
      const url = repositoryUrl(fullName);
      if (!url || !fullName.toLowerCase().startsWith(ownerPrefix) || !Number.isSafeInteger(repo.id) || repo.id <= 0) continue;
      const repositoryId = String(repo.id);
      if (projects.has(repositoryId)) continue;
      projects.set(repositoryId, {
        repositoryId,
        name: fullName.slice(fullName.indexOf("/") + 1),
        fullName,
        url,
        description: typeof repo.description === "string" ? repo.description : "",
        language: typeof repo.language === "string" ? repo.language : "",
        topics: Array.isArray(repo.topics) ? repo.topics.filter((topic) => typeof topic === "string") : [],
        lastPush: typeof repo.pushed_at === "string" ? repo.pushed_at : "",
        fork: repo.fork === true,
        archived: repo.archived === true,
        disabled: repo.disabled === true,
      });
    }

    if (!more || !data.length) return [...projects.values()];
  }
}

async function getEvents(user, access, now) {
  const events = [];
  const feed = `/users/${user}/events${access.token ? "" : "/public"}`;
  for (let page = 1; page <= MAX_EVENTS / 100; page += 1) {
    const { data, more } = await request(`${feed}?per_page=100&page=${page}`, access);
    events.push(...data);
    const oldest = Date.parse(data.at(-1)?.created_at);
    if (oldest <= now - 2 * WEEK_MS || !data.length) return { events, limited: false };
    if (!more) return { events, limited: events.length >= MAX_EVENTS };
  }
  return { events, limited: true };
}

function describeEvent(event) {
  const repo = event.repo?.name;
  const url = repositoryUrl(repo);
  const time = Date.parse(event.created_at);
  if (!url || !Number.isFinite(time)) return null;
  const { action, pull_request: pull, issue, ref_type: refType, head, number } = event.payload || {};
  const pullUrl = githubLink(pull?.html_url) || (Number.isInteger(number) ? `${url}/pull/${number}` : url);
  if (event.type === "PushEvent") {
    return {
      id: event.id, repo, time, label: "Pushed changes",
      url: /^[a-f0-9]{7,40}$/i.test(head || "") ? `${url}/commit/${head}` : url,
    };
  }
  if (event.type === "PullRequestEvent" && (action === "opened" || pull?.merged)) {
    return { id: event.id, repo, time, label: pull?.merged ? "Merged a pull request" : "Opened a pull request", url: pullUrl };
  }
  if (event.type === "IssuesEvent" && ["opened", "closed"].includes(action)) {
    return { id: event.id, repo, time, label: action === "closed" ? "Closed an issue" : "Opened an issue", url: githubLink(issue?.html_url) || url };
  }
  if (event.type === "CreateEvent" && refType === "repository") {
    return { id: event.id, repo, time, label: "Created a repository", url };
  }
  if (event.type === "ReleaseEvent" && action === "published") {
    return { id: event.id, repo, time, label: "Published a release", url: githubLink(event.payload.release?.html_url) || `${url}/releases` };
  }
  return null;
}

function summarizeActivity(result, repositoryNames, now) {
  if (!result) return null;
  const projects = new Set(repositoryNames.map((name) => name.toLowerCase()));
  const seen = new Set();
  const recent = [];
  let previous = 0;
  for (const item of result.events) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    if (!item.public && !projects.has(item.repo?.name?.toLowerCase())) continue;
    const event = describeEvent(item);
    if (!event || event.time > now || event.time < now - 2 * WEEK_MS) continue;
    if (event.time >= now - WEEK_MS) recent.push(event);
    else previous += 1;
  }
  recent.sort((a, b) => b.time - a.time);
  return { current: recent.length, previous, latest: recent.slice(0, 4), limited: result.limited };
}

function focusScope(repos, activity) {
  const activeNames = activity?.latest.map((item) => item.repo.toLowerCase()) || [];
  return activeNames.map((name) => repos.find((repo) => repo.fullName.toLowerCase() === name)).find(Boolean) || repos[0];
}

function inferImprovement(repo, readme) {
  if (readme === "missing") return {
    title: `Add a README to ${repo.name}`,
    detail: "GitHub returned no README for the default branch. Add what the project does, how to run it, and one way to verify it works.",
    url: repo.url,
  };
  if (!repo.description.trim()) return {
    title: `Describe ${repo.name} in one line`,
    detail: "The repository description is blank. Say who the project is for and what it helps them do.",
    url: repo.url,
  };
  return {
    title: `Make ${repo.name} easier to verify`,
    detail: readme === "present"
      ? "Try the README setup from a fresh checkout and document the exact command or manual check that confirms it works."
      : "Check the default branch for setup instructions and add a command or manual check that confirms the project works.",
    url: repo.url,
  };
}

function chooseNext(repo, issue, pull, improvement) {
  if (pull) {
    const action = pull.draft ? "Finish the draft pull request" : "Follow up on pull request";
    return {
      title: `${action} #${pull.number}`,
      detail: pull.title,
      url: pull.url,
      taskTitle: `${action} #${pull.number} in ${repo.name}`,
    };
  }
  if (issue) return {
    title: `Work on issue #${issue.number}`,
    detail: issue.title,
    url: issue.url,
    taskTitle: `Work on issue #${issue.number} in ${repo.name}`,
  };
  return {
    ...improvement,
    taskTitle: improvement.title,
  };
}

async function inspectFocus(repo, user, access, note) {
  const base = `/repos/${repo.fullName}`;
  const [pulls, issues, readme] = await Promise.allSettled([
    request(`${base}/pulls?state=open&sort=updated&direction=desc&per_page=30`, access),
    repo.hasIssues ? request(`${base}/issues?state=open&sort=updated&direction=desc&per_page=30`, access) : Promise.resolve({ data: [] }),
    request(`${base}/readme`, access),
  ]);
  const sameUser = (person) => person?.login?.toLowerCase() === user.toLowerCase();
  const reportedPulls = pulls.value?.data || [];
  const reportedIssues = (issues.value?.data || []).filter((item) => !item.pull_request);
  const ownedPull = reportedPulls.find((item) => sameUser(item.user));
  const assignedIssue = reportedIssues.find((item) => item.assignees?.some(sameUser));
  const availableIssue = assignedIssue || reportedIssues.find((item) => !item.assignees?.length && sameUser(item.user))
    || reportedIssues.find((item) => !item.assignees?.length);
  const shape = (item) => item && ({
    draft: Boolean(item.draft), number: item.number, title: item.title,
    url: githubLink(item.html_url) || repo.url,
  });
  const readmeStatus = readme.status === "fulfilled" ? "present"
    : readme.reason?.status === 404 && !access.token ? "missing" : "unknown";
  if (pulls.status === "rejected" || issues.status === "rejected" || readmeStatus === "unknown") {
    note.push("Some repository checks were unavailable. Open work and documentation suggestions use the data GitHub returned.");
  }
  if (pulls.value?.more || issues.value?.more) note.push("Open work is sampled from the latest 30 results per GitHub endpoint.");
  const improvement = inferImprovement(repo, readmeStatus);
  return {
    repo,
    next: chooseNext(repo, shape(availableIssue), shape(ownedPull), improvement),
    improvement,
    counts: {
      pulls: pulls.value ? reportedPulls.length : null,
      morePulls: Boolean(pulls.value?.more),
      issues: issues.value ? reportedIssues.length : null,
      moreIssues: Boolean(issues.value?.more),
    },
  };
}

export async function loadGithubFocus({ username, token = "", signal, now = Date.now() }) {
  if (token && !isFineGrainedToken(token)) throw new Error("Use a GitHub fine-grained token.");
  const access = { token, signal };
  const profile = token ? await request("/user", access) : null;
  const user = githubUsername(token ? profile.data.login : username);
  if (!user) throw new Error("Enter a GitHub username or profile URL.");

  const userRepos = token ? "/user/repos?affiliation=owner,collaborator,organization_member" : `/users/${user}/repos?type=owner`;
  const [repoResult, eventResult] = await Promise.allSettled([
    request(`${userRepos}&sort=pushed&per_page=100`, access),
    getEvents(user, access, now),
  ]);
  if (repoResult.status === "rejected") throw repoResult.reason;
  const note = [];
  if (repoResult.value.more) note.push("The 100 most recently pushed repositories were checked.");
  const allRepos = repoResult.value.data.filter((repo) => repositoryUrl(repo.full_name));
  const repos = allRepos
    .filter((repo) => !repo.fork && !repo.archived && !repo.disabled)
    .map((repo) => ({
      name: repo.name,
      fullName: repo.full_name,
      description: repo.description || "",
      private: Boolean(repo.private),
      hasIssues: repo.has_issues !== false,
      language: repo.language || "",
      lastPush: repo.pushed_at,
      url: repositoryUrl(repo.full_name),
    }));
  const activity = summarizeActivity(eventResult.value, allRepos.map((repo) => repo.full_name), now);
  if (!activity) note.push("GitHub activity couldn't be loaded. Try refreshing for the weekly comparison.");
  if (activity?.limited) note.push("GitHub's event limit may make the weekly comparison incomplete.");
  const focusRepo = focusScope(repos, activity);
  const focus = focusRepo ? await inspectFocus(focusRepo, user, access, note) : null;
  return {
    user, repos, activity, focus, note, fetchedAt: now,
    privateSession: Boolean(token),
    profileUrl: `${SITE}/${user}`,
  };
}

export function githubActivityText(activity) {
  if (!activity) return "GitHub activity is unavailable.";
  return `${activity.current} tracked project ${activity.current === 1 ? "event" : "events"} in the last seven days, compared with ${activity.previous} in the seven days before.`;
}
