Vandrouka responsive CSS Modules build fix

Fixes Next.js CSS Modules "selector is not pure" errors introduced by 320px hardening.
Bare input/select/textarea selectors are now scoped under local module classes.

Apply over C:\vandrouka, then rerun client type-check/build.
