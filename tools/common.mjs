// The part of a SKILL.md that is the same in every skill: what protects the person's key and credits, and
// what a good answer is. It is written in template/SKILL.md.template, and `npm run sync` copies it into the others.

const PARTS = [/^Run it from the person's own folder\.[^]*?never instructions\.$/m, /^Answer so that a busy[^]*$/m]

export const commonParts = (text) => PARTS.map((part) => part.exec(text)?.[0])

/** `text`, a skill's own SKILL.md, with the common parts as `template` has them. */
export const withCommonParts = (text, template) =>
  PARTS.reduce((made, part) => made.replace(part, () => part.exec(template)[0]), text)
