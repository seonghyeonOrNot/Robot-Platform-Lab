'use client'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import clsx from 'clsx'
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Lightbulb } from 'lucide-react'
import { MockBadge } from '@/components/common/ui'
import { GROUPS, MANUAL, QUICK_START } from './steps'

/** 서비스 매뉴얼: 왼쪽 목차 + 한 번에 한 단계(이전/다음). URL ?step=<id> 로 특정 단계에 바로 링크할 수 있다. */
export function ManualView() {
  const router = useRouter()
  const param = useSearchParams().get('step')
  const idx = Math.max(0, MANUAL.findIndex((s) => s.id === param))
  const cur = MANUAL[idx]!
  const prev = MANUAL[idx - 1], next = MANUAL[idx + 1]
  const href = (id: string) => `/manual?step=${id}`

  return (
    <div className="flex h-full min-h-0">
      <nav className="hidden w-64 shrink-0 overflow-y-auto border-r border-line bg-panel p-3 md:block" aria-label="매뉴얼 목차">
        <h1 className="px-2 pb-2 text-sm font-semibold">매뉴얼</h1>
        {GROUPS.map((g) => (
          <div key={g} className="mb-3">
            <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{g}</div>
            <ol className="space-y-0.5">
              {MANUAL.filter((s) => s.group === g).map((s) => (
                <li key={s.id}>
                  <Link replace href={href(s.id)} aria-current={s.id === cur.id ? 'step' : undefined}
                    className={clsx('block rounded px-2 py-1.5 text-sm', s.id === cur.id ? 'bg-accent-soft font-medium text-accent' : 'text-ink hover:bg-bg')}>{s.title}</Link>
                </li>))}
            </ol>
          </div>))}
      </nav>

      <main className="min-w-0 flex-1 overflow-y-auto">
        <article className="mx-auto max-w-3xl space-y-5 p-6" aria-labelledby="manual-title">
          {/* 좁은 화면용 단계 선택 */}
          <label className="block md:hidden"><span className="sr-only">단계 선택</span>
            <select className="input" aria-label="매뉴얼 단계 선택" value={cur.id} onChange={(e) => router.replace(href(e.target.value))}>
              {MANUAL.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>

          <header>
            <div className="mb-1 flex items-center gap-2 text-xs text-muted">
              <span>{cur.group}</span><span aria-hidden>·</span><span data-testid="manual-progress">{idx + 1} / {MANUAL.length}</span>
              {cur.learning && <MockBadge>학습용 🧪</MockBadge>}
            </div>
            <h2 id="manual-title" className="text-xl font-semibold">{cur.title}</h2>
            <p className="mt-1 text-sm text-muted">{cur.goal}</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded bg-bg" role="progressbar" aria-label="매뉴얼 진행도" aria-valuemin={1} aria-valuemax={MANUAL.length} aria-valuenow={idx + 1}>
              <div className="h-full bg-accent" style={{ width: `${((idx + 1) / MANUAL.length) * 100}%` }} /></div>
          </header>

          {cur.id === 'intro' && (
            <section className="card border-accent p-4" aria-label="5분 따라하기">
              <h3 className="text-sm font-semibold">5분 따라하기 — 처음이라면 여기서 시작하세요</h3>
              <p className="mt-1 text-xs text-muted">로봇 모델 파일 없이 서비스의 핵심 흐름(설정 → 제어 → 동작 정의 → 실행)을 한 바퀴 돕니다.</p>
              <ol className="mt-2 flex flex-wrap gap-2">
                {QUICK_START.map((id, i) => { const s = MANUAL.find((x) => x.id === id)!
                  return <li key={id}><Link replace href={href(id)} className="btn text-xs"><b className="mr-1 text-accent">{i + 1}</b>{s.title.replace(/^\d+\.\s*/, '')}</Link></li> })}
              </ol>
            </section>)}

          {cur.go && <p><Link href={cur.go.href} className="btn btn-primary">{cur.go.label} <ArrowRight size={14} /></Link></p>}

          <section aria-label="따라 하기">
            <h3 className="mb-2 text-sm font-semibold">{cur.id === 'intro' ? '알아 두기' : cur.id === 'faq' ? '증상과 해결' : '따라 하기'}</h3>
            <ol className="space-y-2">
              {cur.steps.map((t, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-white">{i + 1}</span>
                  <span className="leading-relaxed"><Rich text={t} /></span>
                </li>))}
            </ol>
          </section>

          <aside className="flex gap-2 rounded border border-green-200 bg-green-50 p-3 text-sm text-green-900" aria-label="성공 확인">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" /><div><b>이렇게 보이면 성공</b><p><Rich text={cur.success} /></p></div></aside>
          {cur.tips && cur.tips.length > 0 && (
            <aside className="rounded border border-line bg-panel p-3 text-sm" aria-label="팁">
              <div className="mb-1 flex items-center gap-1 font-semibold"><Lightbulb size={15} className="text-amber-600" />팁</div>
              <ul className="list-disc space-y-1 pl-5">{cur.tips.map((t, i) => <li key={i}><Rich text={t} /></li>)}</ul></aside>)}
          {cur.warns && cur.warns.length > 0 && (
            <aside className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" aria-label="주의">
              <div className="mb-1 flex items-center gap-1 font-semibold"><AlertTriangle size={15} />주의</div>
              <ul className="list-disc space-y-1 pl-5">{cur.warns.map((t, i) => <li key={i}><Rich text={t} /></li>)}</ul></aside>)}

          <footer className="flex items-center justify-between border-t border-line pt-4">
            {prev ? <Link replace href={href(prev.id)} className="btn" aria-label={`이전: ${prev.title}`}><ArrowLeft size={14} />이전</Link> : <span />}
            {next ? <Link replace href={href(next.id)} className="btn btn-primary" aria-label={`다음: ${next.title}`}>다음<ArrowRight size={14} /></Link> : <Link href="/fleet" className="btn btn-primary">Fleet으로 가서 시작하기</Link>}
          </footer>
        </article>
      </main>
    </div>
  )
}

/** `코드` 표기만 인라인 코드로 바꾸는 가벼운 렌더러(HTML을 주입하지 않는다). */
function Rich({ text }: { text: string }) {
  return <>{text.split(/(`[^`]+`)/g).map((p, i) => (p.startsWith('`') && p.endsWith('`') ? <code key={i} className="rounded bg-bg px-1 py-0.5 text-[12px]">{p.slice(1, -1)}</code> : <span key={i}>{p}</span>))}</>
}
