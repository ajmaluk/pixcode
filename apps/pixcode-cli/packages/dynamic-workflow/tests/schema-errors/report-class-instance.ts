// Class instances are not pure data (methods and prototypes cannot cross JSON boundaries) - report and ask<T> are also rejected.
class Finding {
  constructor(readonly path: string) {}
  describe(): string {
    return this.path;
  }
}

report(new Finding("src/a.ts")); // error
