import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "public/unity", ".wrangler", ".claude"] },
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unused-vars": "error",
      "@typescript-eslint/no-unused-expressions": "off", // short-circuit calls are house style
      eqeqeq: "error",
    },
  },
  // the picture must come out the same every time: see src/scene/random.ts
  {
    files: ["src/{scene,type,materials,studio,app}/**/*.ts"],
    rules: { "no-restricted-properties": ["error", { object: "Math", property: "random", message: "Use rng(seed, i, salt), or saved scenes stop matching." }] },
  },
  // building letters must not depend on the page, so it can move to a worker
  {
    files: ["src/{scene,type,materials,studio}/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: ["**/app/*", "**/ui/*"] }], "no-restricted-globals": ["error", "document", "localStorage"] },
  },
);
