/**
 * Leaving for the résumé: the back link (components/shop/BackLink.tsx) asks whatever model is on the page to close up,
 * and the model answers with where it stands and the picture it wears. Nobody answers on the shop's other pages, or
 * with the model scrolled away, and the link just goes.
 */
export const LEAVE_EVENT = "sally:leave";
/** Where the closed model stands in the window, and its picture's address; null when it can't say. */
export type Leaving = { x: number; y: number; w: number; h: number; img: string } | null;
export type Leave = (at: Leaving) => void;
