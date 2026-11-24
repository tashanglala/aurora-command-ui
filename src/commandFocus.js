export const AURORA_PREFIX = /^(?:(?:hey|hi|ok|okay) )?aurora\b[\s:-]*/;
export const AURORA_PREFIX_RAW = /^(?:(?:hey|hi|ok|okay)[,\s]+)?aurora\b[,\s:-]*/i;

export const isFocusCommand = (text) =>
  /^(?:please )?(?:what (?:should|can) i (?:improve|do next|focus on)|what to (?:improve|do next)|how can i improve)(?: please)?$/.test(text);

export const isStopCommand = (text) =>
  /^(?:please )?(?:stop(?: (?:talking|reading(?: (?:the )?news)?|speaking|playback|the video|listening|companion(?: mode)?|rant(?: mode)?))?|shut up|be quiet|quiet|silence|hush|cancel|abort|close(?: (?:this|the card|the player))?)(?: please| aurora)?$/.test(text);

export function focusAdvice({ nextTask, today, github, openSession, learningLevel }) {
  if (nextTask) {
    const title = nextTask.title;
    if (nextTask.due && nextTask.due < today) {
      return { text: `Start with “${title}.” It's your oldest overdue task. Set aside 20 minutes for one concrete step.`, showTasks: true };
    }
    if (nextTask.due === today) {
      return { text: `Focus on “${title}” first. It's due today. Give it 20 minutes of uninterrupted work.`, showTasks: true };
    }
    return { text: `Make progress on “${title}” next. Pick one part you can finish in 20 minutes.`, showTasks: true };
  }

  const focus = github?.focus;
  if (github?.privateSession === false && focus && !focus.repo.private && focus.improvement) {
    const { improvement, repo } = focus;
    return {
      text: `From your last GitHub check, focus on ${repo.name}. ${improvement.title}. ${improvement.detail}`,
      link: improvement.url,
    };
  }
  if (openSession) {
    return { text: `Finish your current study session, “${openSession.title}.” Write down one thing you can put into practice.` };
  }
  if (learningLevel) {
    return { text: `Continue your study path at ${learningLevel.name}. Finish one lesson and record one thing you can practice.` };
  }
  return { text: "Pick one project or skill to work on this week. Add a small, measurable next step to your planner." };
}
