import axios from 'axios';
import { errorMessage } from '@/lib/api';

export function sellerArtworkError(cause: unknown, fallback: string) {
  const status = axios.isAxiosError(cause) ? cause.response?.status : undefined;
  switch (status) {
    case 401: return '로그인이 만료되었습니다. 다시 로그인해 주세요.';
    case 403: return '이 작품을 조회하거나 업로드할 권한이 없습니다.';
    case 404: return '작품이 없거나 접근할 수 없습니다.';
    default: return errorMessage(cause, fallback);
  }
}
