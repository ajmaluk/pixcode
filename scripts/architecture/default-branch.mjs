export function selectDefaultBranchRef({ originHead, hasCommit }) {
  // Bug reason: A newly created branch on its first push has no remote SHA; falling back directly to origin/main
  // would miscalculate historical differences not yet merged from staging into main as changes on this branch, and erroneously expand the architecture check scope.
  return ["origin/staging", originHead, "origin/main", "origin/master", "main", "master"].find(
    (candidate) => candidate && hasCommit(candidate),
  );
}
