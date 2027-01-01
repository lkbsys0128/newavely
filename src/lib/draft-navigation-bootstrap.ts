// Install before the App Router's popstate handler can synchronously unmount
// a dirty editor. The inline bridge stays inert unless an editor registers.
export const draftNavigationBootstrapScript =
  "window.addEventListener('popstate',function(event){var guard=window.__newavelyDraftPopstate;if(guard)guard(event);},true);";
