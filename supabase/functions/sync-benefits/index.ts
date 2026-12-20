// 행정안전부 공공서비스(혜택) API → public.region_benefits 동기화
// 하루 1번 pg_cron이 호출해요. 6시간 안에 성공한 동기화가 있으면 건너뛰어요(남용 방지).
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://api.odcloud.kr/api/gov24/v3/serviceList";
const STRONG = /(임신|임산부|출산|산모|산후|신생아|난임|태아|아이맞이|첫만남|부모급여|아동수당|다자녀|출생|기저귀|분유|조리원|영아|영유아|육아휴직|배우자 출산)/;
const CARE = /(보육|육아|양육|돌봄|어린이집|아이)/;
const DROP_FIELD = /(문화·환경|행정·안전|농림축산어업|고용·창업)/;
const DROP_NAME = /(장학|주차|캠핑|수영장|체육|유스호스텔|교통약자|평생교육|대학)/;
const NATIONAL = /(중앙행정기관|공공기관)/;
function keep(it: Row) {
  const field = String(it["서비스분야"] ?? "");
  const name = String(it["서비스명"] ?? ""), summary = String(it["서비스목적요약"] ?? ""), target = String(it["지원대상"] ?? "");
  if (DROP_FIELD.test(field) || DROP_NAME.test(name)) return false;
  if (field.includes("임신") || field.includes("출산")) return true;
  if (STRONG.test(name) || STRONG.test(summary)) return true;
  if (field.includes("보육") && CARE.test(name + summary + target)) return true;
  return false;
}

type Row = Record<string, unknown>;
const s = (v: unknown, n = 4000) => (v == null ? null : String(v).slice(0, n));


Deno.serve(async (_req) => {
  const probe = false; // 시험용 모드는 배포본에서 꺼 둬요
  let key = (Deno.env.get("DATA_GO_KR_KEY") ?? "").trim();
  // Encoding 키(%2B 등)를 넣었어도 동작하도록 한 번 풀어줘요. URL에 넣을 때 다시 인코딩돼요.
  if (/%[0-9A-Fa-f]{2}/.test(key)) { try { key = decodeURIComponent(key); } catch { /* 그대로 사용 */ } }
  if (!key) return Response.json({ ok: false, error: "DATA_GO_KR_KEY 비밀값이 없어요" }, { status: 500 });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  if (!probe) {
    const { data: last } = await db.from("sync_runs").select("finished_at").eq("ok", true)
      .gte("finished_at", new Date(Date.now() - 6 * 3600e3).toISOString()).limit(1);
    if (last && last.length) return Response.json({ ok: true, skipped: "최근 6시간 안에 동기화했어요" });
  }

  const run = probe ? null : (await db.from("sync_runs").insert({}).select("id").single()).data;
  try {
    const perPage = probe ? 300 : 1000;
    let page = 1, total = Infinity, fetched = 0;
    const kept: Row[] = [];
    const regions = new Map<string, { sido: string; sigungu: string | null }>();
    const samples: Row[] = [];
    while ((page - 1) * perPage < total && page <= 40) {
      const q = new URL(API);
      q.searchParams.set("page", String(page));
      q.searchParams.set("perPage", String(perPage));
      q.searchParams.set("returnType", "JSON");
      q.searchParams.set("serviceKey", key);
      const r = await fetch(q, { headers: { accept: "application/json" } });
      if (!r.ok) throw new Error(`API ${r.status}: ${(await r.text()).slice(0, 300)}`);
      const j = await r.json();
      total = Number(j.totalCount ?? 0);
      const items: Row[] = j.data ?? [];
      fetched += items.length;
      for (const it of items) {
        const t = String(it["소관기관유형"] ?? ""), nm = String(it["소관기관명"] ?? "").trim(), cd = String(it["소관기관코드"] ?? "");
        if (cd && !regions.has(cd)) {
          if (t === "광역시도" && nm) regions.set(cd, { sido: nm, sigungu: null });
          else if (t === "시군구" && nm.includes(" ")) { const [sd, ...rest] = nm.split(/\s+/); regions.set(cd, { sido: sd, sigungu: rest.join(" ") }); }
        }
        if (!keep(it)) continue;
        if (probe && samples.length < 25) samples.push({ 서비스명: it["서비스명"], 서비스분야: it["서비스분야"], 소관기관명: it["소관기관명"], 소관기관유형: it["소관기관유형"], 소관기관코드: it["소관기관코드"] });
        const orgName = s(it["소관기관명"], 100), orgType = s(it["소관기관유형"], 50);
        const detail = s(it["상세조회URL"], 500);
        kept.push({
          service_id: s(it["서비스ID"], 60), name: s(it["서비스명"], 300), field: s(it["서비스분야"], 100),
          summary: s(it["서비스목적요약"]), target: s(it["지원대상"]), criteria: s(it["선정기준"]),
          support: s(it["지원내용"]), apply_method: s(it["신청방법"]), deadline: s(it["신청기한"], 500),
          support_type: s(it["지원유형"], 100), org_name: orgName, org_type: orgType, org_code: s(it["소관기관코드"], 20),
          sido: null, sigungu: null, scope: null, dept: s(it["부서명"], 200), phone: s(it["전화문의"], 300), receive_org: s(it["접수기관"], 300),
          detail_url: detail && detail.startsWith("https://") ? detail : null, modified_at: s(it["수정일시"], 40),
          synced_at: new Date().toISOString(),
        });
      }
      if (probe) return Response.json({ ok: true, totalCount: total, fieldsOfFirst: Object.keys(items[0] ?? {}), samples });
      page++;
    }
    // 기관코드로 지역 연결 (산하 공단·재단도 같은 코드를 써요)
    const rows: Row[] = [];
    for (const r of kept) {
      if (!r.service_id || !r.name) continue;
      const reg = regions.get(String(r.org_code ?? ""));
      if (reg) { r.sido = reg.sido; r.sigungu = reg.sigungu; r.scope = reg.sigungu ? "sigungu" : "sido"; }
      else if (NATIONAL.test(String(r.org_type ?? ""))) { r.scope = "national"; }
      else continue; // 지역을 알 수 없는 지방 기관 혜택은 제외
      rows.push(r);
    }
    const regRows = [...regions.entries()].map(([org_code, v]) => ({ org_code, sido: v.sido, sigungu: v.sigungu, synced_at: new Date().toISOString() }));
    for (let i = 0; i < regRows.length; i += 500) {
      const { error } = await db.from("regions").upsert(regRows.slice(i, i + 500), { onConflict: "org_code" });
      if (error) throw error;
    }
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await db.from("region_benefits").upsert(rows.slice(i, i + 500), { onConflict: "service_id" });
      if (error) throw error;
    }
    // 이번에 받은 목록에 없는 오래된 혜택 정리
    if (rows.length > 50) {
      const startedIso = new Date(Date.now() - 2 * 3600e3).toISOString();
      await db.from("region_benefits").delete().lt("synced_at", startedIso);
    }
    await db.from("sync_runs").update({ finished_at: new Date().toISOString(), ok: true, fetched, kept: rows.length }).eq("id", run!.id);
    return Response.json({ ok: true, fetched, kept: rows.length });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e).slice(0, 500);
    if (run) await db.from("sync_runs").update({ finished_at: new Date().toISOString(), ok: false, note: msg }).eq("id", run.id);
    return Response.json({ ok: false, error: msg }, { status: 500 });
  }
});
