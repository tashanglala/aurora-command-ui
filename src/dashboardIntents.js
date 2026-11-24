const brainTarget = /^(?:my |the )?second[ -]brain$/;
const brainRequest = /^(?:open|show(?: me)?|display|go to) (?:my |the )?second[ -]brain$/;
const github = "git[ -]?hub";
const githubRequest = new RegExp(
  `^(?:(?:open|show(?: me)?|check(?: on)?|display|give me|tell me(?: about)?|how is|hows|what is|whats) )?(?:my |the )?${github} (?:status|progress|activity)(?: report)?$`,
);
const githubQuestion = new RegExp(`^how am i doing on ${github}$`);

function targetFor(phrase, inCompound) {
  const request = phrase.replace(/^(?:(?:can|could|would) you(?: please)?|please) /, "").replace(/ please$/, "");
  if (brainRequest.test(request) || (inCompound && brainTarget.test(request))) return "brain";
  if (githubRequest.test(request) || githubQuestion.test(request)) return "github";
  return null;
}

export function parseDashboardIntent(normalized) {
  const command = normalized.replace(/^(?:(?:hey|hi|ok|okay) )?aurora\b[ :-]*|^[: -]+/, "");
  const parts = command.split(/ (?:and(?: then)?|then|along with|as well as|plus|with) /);
  if (parts.length > 2) return null;

  const first = targetFor(parts[0], parts.length === 2);
  if (!first) return null;
  if (parts.length === 1) return { brain: first === "brain", github: first === "github" };

  const second = targetFor(parts[1], true);
  return second && second !== first ? { brain: true, github: true } : null;
}
