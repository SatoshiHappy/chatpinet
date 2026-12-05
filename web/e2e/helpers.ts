// E2E の準備に使う API の呼び方(契約のバージョンの見出し・作って id を受ける・名前の重なりを避ける印)
import { expect, type APIRequestContext } from "@playwright/test";
import {
  CONTRACT_VERSION,
  CONTRACT_VERSION_HEADER,
} from "../shared/contract-version";

export const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION };

/** 作る(201 を確かめて、作ったものの id を返す) */
export async function post(
  request: APIRequestContext,
  path: string,
  data: unknown,
) {
  const res = await request.post(path, { headers, data });
  expect(res.status(), `${path} ${await res.text()}`).toBe(201);
  return ((await res.json()) as { id: number }).id;
}

/** 走るたびに違う短い文字(並んで走る E2E が同じ手元の DO に書くので、名前を重ねない) */
export const unique = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
