const GITHUB_API = 'https://api.github.com';

function getEnv(key: string): string {
  const raw = process.env[key];
  if (!raw) throw new Error(`Missing environment variable: ${key}`);
  // Vercel UI 등에서 복붙 시 흔히 섞이는 따옴표/공백/줄바꿈을 제거
  return raw.trim().replace(/^["']|["']$/g, '');
}

function headers(): Record<string, string> {
  return {
    Authorization: `Bearer ${getEnv('GITHUB_PAT')}`,
    Accept: 'application/vnd.github.v3+json',
    'Content-Type': 'application/json',
  };
}

function repoUrl(path: string): string {
  const owner = getEnv('GITHUB_REPO_OWNER');
  const repo = getEnv('GITHUB_REPO_NAME');
  return `${GITHUB_API}/repos/${owner}/${repo}/contents/${path}`;
}

export interface GitHubFileResponse {
  sha: string;
  content: string;
  encoding: string;
  download_url: string;
}

export async function getFileContent(path: string): Promise<GitHubFileResponse> {
  // 쓰기(updateFile)가 main 이므로 읽기도 main 으로 고정(기본 브랜치가 바뀌어도 sha 가 어긋나지 않게)
  const res = await fetch(`${repoUrl(path)}?ref=main`, { headers: headers() });
  if (!res.ok) {
    throw new Error(`GitHub GET ${path}: ${res.status} ${res.statusText}`);
  }
  return res.json() as Promise<GitHubFileResponse>;
}

/** content가 Buffer면 그대로(이미지 같은 바이너리), 문자열이면 UTF-8로 올린다 */
export async function createFile(
  path: string,
  content: string | Buffer,
  message: string,
): Promise<void> {
  const body = JSON.stringify({
    message,
    content: (typeof content === 'string' ? Buffer.from(content, 'utf-8') : content).toString('base64'),
    branch: 'main',
  });
  const res = await fetch(repoUrl(path), {
    method: 'PUT',
    headers: headers(),
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub PUT (create) ${path}: ${res.status} - ${text}`);
  }
}

export async function updateFile(
  path: string,
  content: string,
  sha: string,
  message: string,
): Promise<void> {
  const body = JSON.stringify({
    message,
    content: Buffer.from(content, 'utf-8').toString('base64'),
    sha,
    branch: 'main',
  });
  const res = await fetch(repoUrl(path), {
    method: 'PUT',
    headers: headers(),
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub PUT (update) ${path}: ${res.status} - ${text}`);
  }
}

export async function deleteFile(
  path: string,
  sha: string,
  message: string,
): Promise<void> {
  const body = JSON.stringify({
    message,
    sha,
    branch: 'main',
  });
  const res = await fetch(repoUrl(path), {
    method: 'DELETE',
    headers: headers(),
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub DELETE ${path}: ${res.status} - ${text}`);
  }
}
