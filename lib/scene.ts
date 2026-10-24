// Which photo backdrop each side of the app uses (components/SceneBackdrop.tsx). Shared by the server layout (the
// first-paint script) and the client component, so it lives outside the "use client" file.
export type Scene = "yard" | "roof" | "owner";
export const sceneFor = (path: string): Scene | null =>
  /^\/admin(\/|$)/.test(path) ? "owner" : /^\/s(\/|$)/.test(path) ? "yard" : /^\/r(\/|$)/.test(path) ? "roof" : null;

/** Runs before first paint (layout <head>), so the right look shows straight away. Keep in step with sceneFor. */
export const SCENE_SCRIPT = `(function(){try{var p=location.pathname;var s=/^\\/admin(\\/|$)/.test(p)?"owner":/^\\/s(\\/|$)/.test(p)?"yard":/^\\/r(\\/|$)/.test(p)?"roof":"";if(s)document.documentElement.setAttribute("data-scene",s);}catch(e){}})();`;
