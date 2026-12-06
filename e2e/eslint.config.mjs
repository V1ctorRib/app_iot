import { baseConfig } from "@botoeira/config/eslint";

export default [...baseConfig, { ignores: ["test-results/**", "playwright-report/**"] }];
