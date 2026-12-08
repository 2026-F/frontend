import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-config-prettier';

export default defineConfig([
  ...nextVitals,
  prettier,
  // 기존 코드의 신규 React 규칙 위반은 별도 정리 전까지 경고로 표시한다.
  { rules: {
    'react-hooks/set-state-in-effect': 'warn',
    'react-hooks/immutability': 'warn',
    'react-hooks/refs': 'warn',
  } },
  globalIgnores(['.next/**', '.next-dev/**', 'out/**', 'build/**', 'next-env.d.ts']),
]);
