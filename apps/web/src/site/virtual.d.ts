declare module "virtual:documents" {
  const documents: import("./documents.ts").Document[];
  export default documents;
}
declare module "virtual:guide" {
  const guide: import("./documents.ts").Guide;
  export default guide;
}
