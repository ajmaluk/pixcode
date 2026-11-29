export interface BrowserLocalPreviewContract {
  /** Only called by trusted hosts; authorizes its directory after verifying the file. Non-file URLs are returned unchanged and no new permissions are granted. */
  resolveNavigation(url: string): Promise<string>;
  /** The signature and real path are re-verified for each request; there is no writing capability and no business events are issued. */
  respond(request: Request): Promise<Response>;
}
