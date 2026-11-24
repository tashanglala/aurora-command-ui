import React, { useRef } from "react";
import { ArrowRight, ExternalLink, Plus } from "lucide-react";
import { githubActivityText } from "./github.js";
import "./github-focus.css";

const TOKEN_DOCS = "https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#creating-a-fine-grained-personal-access-token";

function githubDate(value) {
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function SourceLink({ href, children }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}<ExternalLink size={13} aria-hidden="true" /></a>;
}

export function GithubConnection({ username, onUsername, onRefresh, onPrivate, onDisconnect, github, busy }) {
  const token = useRef(null);
  const privateSession = github?.privateSession;
  return (
    <div className="github-connection">
      {privateSession ? (
        <div className="github-actions">
          <p>Private session for <strong>@{github.user}</strong></p>
          <button type="button" onClick={onDisconnect}>End private session</button>
        </div>
      ) : (
        <>
          <form className="github-form" onSubmit={(event) => { event.preventDefault(); onRefresh(); }}>
            <label>GitHub username or profile URL<input value={username} onChange={(event) => onUsername(event.target.value)} autoComplete="off" spellCheck={false} placeholder="tashanglala" /></label>
            <button type="submit" disabled={busy}>{github ? "Refresh GitHub" : "Connect GitHub"}</button>
          </form>
          <details className="github-private">
            <summary>Connect private repositories</summary>
            <p>Create a fine-grained token for the repositories you want to see. Set Contents, Issues and Pull requests to read-only. Add read access for Events under account permissions to include private activity.</p>
            <SourceLink href={TOKEN_DOCS}>Create a fine-grained token</SourceLink>
            <form className="github-form" onSubmit={(event) => {
              event.preventDefault();
              const value = token.current.value.trim();
              token.current.value = "";
              onPrivate(value);
            }}>
              <label>Fine-grained token<input type="password" ref={token} autoComplete="new-password" spellCheck={false} required /></label>
              <button type="submit" disabled={busy}>Connect for this session</button>
            </form>
            <p>Aurora keeps the token in memory until you end the session or close the app.</p>
          </details>
        </>
      )}
    </div>
  );
}

export function GithubStatusContent({ github, status, busy, onRefresh, onSettings, onAdd, added, activityFirst = true }) {
  return (
    <>
      {status && <p className="github-status" role="status">{status}</p>}
      {github && <GithubReport github={github} onAdd={onAdd} added={added} compact activityFirst={activityFirst} />}
      <div className="github-actions github-status-actions">
        {onRefresh && <button type="button" onClick={onRefresh} disabled={busy}>Refresh GitHub</button>}
        <button type="button" onClick={onSettings}>GitHub settings</button>
      </div>
    </>
  );
}

export function GithubReport({ github, onAdd, added, compact = false, activityFirst = false }) {
  const { activity, focus } = github;
  const showImprovement = focus && focus.next.title !== focus.improvement.title;
  const delta = activity && activity.current - activity.previous;
  const weeklyActivity = (
    <div className="github-progress">
      <h3>Activity this week</h3>
      {activity ? (
        <>
          <div className="github-week" aria-label={githubActivityText(activity)}>
            <div><strong>{activity.current}</strong><span>Last 7 days</span></div>
            <ArrowRight size={16} aria-hidden="true" />
            <div><strong>{activity.previous}</strong><span>Prior 7 days</span></div>
            {delta !== 0 && <p>{Math.abs(delta)} {delta > 0 ? "more" : "fewer"} tracked events</p>}
          </div>
          {!compact && <p className="github-caption">Counts pushes, opened or merged pull requests, opened or closed issues, new repositories and releases returned by GitHub.</p>}
        </>
      ) : <p>GitHub activity is unavailable.</p>}
    </div>
  );
  return (
    <div className={`github-report${compact ? " compact" : ""}`}>
      {activityFirst && weeklyActivity}
      {focus ? (
        <div className="github-next">
          <p className="github-caption">Next step in {focus.repo.fullName}</p>
          <h3>{focus.next.title}</h3>
          <p>{focus.next.detail}</p>
          <div className="github-actions">
            <SourceLink href={focus.next.url}>Open in GitHub</SourceLink>
            <button type="button" disabled={added} onClick={onAdd}><Plus size={14} aria-hidden="true" />{added ? "Added to planner" : "Add to planner"}</button>
          </div>
        </div>
      ) : <p>No active, original repositories were found for this account.</p>}

      {!activityFirst && weeklyActivity}

      {showImprovement && (
        <div className="github-improvement">
          <h3>What to improve</h3>
          <p><strong>{focus.improvement.title}.</strong> {focus.improvement.detail}</p>
        </div>
      )}
      {focus && !compact && (
        <p className="github-caption github-open-work">
          {focus.counts.pulls === null ? "Pull requests unavailable" : `${focus.counts.pulls}${focus.counts.morePulls ? "+" : ""} open pull requests`}
          {" · "}
          {focus.counts.issues === null ? "Issues unavailable" : `${focus.counts.issues}${focus.counts.moreIssues ? "+" : ""} open issues`}
        </p>
      )}
      {!compact && Boolean(activity?.latest.length) && (
        <div className="github-recent">
          <h3>Recent activity</h3>
          <ul>{activity.latest.map((event) => (
            <li key={event.id}><SourceLink href={event.url}>{event.label} · {event.repo}</SourceLink><small>{githubDate(event.time)}</small></li>
          ))}</ul>
        </div>
      )}
      {!compact && Boolean(github.repos.length) && (
        <details className="github-repositories">
          <summary>{github.repos.length} active {github.repos.length === 1 ? "repository" : "repositories"}</summary>
          {github.repos.map((repo) => (
            <a className="repo-row" key={repo.fullName} href={repo.url} target="_blank" rel="noreferrer">
              <div><strong>{repo.fullName}</strong>{repo.description && <small>{repo.description}</small>}</div>
              <span>{repo.language || "GitHub"}{repo.lastPush ? ` · ${githubDate(repo.lastPush)}` : ""}</span>
            </a>
          ))}
        </details>
      )}
      {github.note.map((item) => <p className="github-caption" key={item}>{item}</p>)}
      {(!compact || activityFirst) && <p className="github-caption">Updated {githubDate(github.fetchedAt)} at {new Date(github.fetchedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · <SourceLink href={github.profileUrl}>@{github.user}</SourceLink></p>}
    </div>
  );
}
