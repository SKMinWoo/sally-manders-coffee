/** The résumé site: its Study zooms into the shop, and every page of the shop links back to it. */
export const PORTFOLIO = "https://alex-minwoo-kim.vercel.app";

/** This repository, whose Actions runs may report figures. Public, so not a secret. */
export const REPO = "SKMinWoo/sally-manders-coffee";

/** A file on GitHub at the commit this build was made from, so a link shows the code that is running;
 *  main where the build doesn't know its commit (a laptop). */
export const sourceUrl = (path: string) => `https://github.com/${REPO}/blob/${process.env.NEXT_PUBLIC_SHOP_SHA || "main"}/${path}`;
