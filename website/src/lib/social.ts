/**
 * BoltGrab's social profiles: the one list the footer, the blog and the structured data (`sameAs`) all read.
 * To add or remove a profile, change it here; put its icon in public/img/social/.
 */
export interface SocialLink {
  name: string;
  href: string;
  /** Icon path under public/ (single-colour SVG; the page decides the colour). */
  icon: string;
  /** Set false for links that are not a profile of the brand itself, so they stay out of the structured data `sameAs`. */
  sameAs?: boolean;
}

export const SOCIAL: SocialLink[] = [
  { name: "X", href: "https://x.com/boltgrab0", icon: "/img/social/x.svg" },
  { name: "Threads", href: "https://www.threads.com/@boltgrab", icon: "/img/social/threads.svg" },
  { name: "Instagram", href: "https://www.instagram.com/boltgrab/", icon: "/img/social/instagram.svg" },
  { name: "Medium", href: "https://medium.com/@shaitaj54", icon: "/img/social/medium.svg" },
  { name: "Dev.to", href: "https://dev.to/taj_shai_694f78c2277b923d", icon: "/img/social/devdotto.svg" },
  { name: "Quora", href: "https://www.quora.com/profile/Taj-Shai-1", icon: "/img/social/quora.svg" },
  { name: "Reddit", href: "https://www.reddit.com/user/boltgrab0/", icon: "/img/social/reddit.svg" },
  { name: "Wikipedia", href: "https://en.wikipedia.org/wiki/User:TajShai-BoltGrab", icon: "/img/social/wikipedia.svg", sameAs: false },
];
