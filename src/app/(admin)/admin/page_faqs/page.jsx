"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Info, ExternalLink, Plus, ArrowUp, ArrowDown, Trash2, Copy } from "lucide-react";
import {
  PageHead,
  FormCard,
  Field,
  Input,
  Textarea,
  Button,
  FieldNote,
  SectionTitle,
  Badge,
  ConfirmDialog,
  Toast,
  SearchInput,
} from "@/app/(admin)/admin/components/AdminUI";

const SITE = "https://www.mrserviceexpert.com";

/** Same rule as lib/pageReviews normalizePageUrl, for display. */
function clean(input) {
  const s = String(input || "").trim().replace(/^https?:\/\/[^/]+/i, "").split(/[?#]/)[0];
  return s.toLowerCase().replace(/\/+/g, "/").replace(/^\/|\/$/g, "");
}

const blank = () => ({ q: "", a: "" });

export default function PageFaqsPage() {
  const [pages, setPages] = useState([]);
  const [filter, setFilter] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [page, setPage] = useState(null); // { url, faqs, exists, current }
  const [items, setItems] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [toast, setToast] = useState(null);

  const say = (message, type = "success") => setToast({ type, message });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const loadPages = useCallback(async () => {
    try {
      const d = await (await fetch("/api/admin/page_faqs")).json();
      if (d.success) setPages(d.pages || []);
      else say(d.message, "error");
    } catch (e) {
      say(e.message, "error");
    }
  }, []);

  useEffect(() => {
    loadPages();
  }, [loadPages]);

  const open = async (raw) => {
    const url = clean(raw);
    if (!url) return;
    if (dirty && !window.confirm("You have unsaved changes. Open another page anyway?")) return;
    setLoading(true);
    try {
      const d = await (await fetch(`/api/admin/page_faqs?url=${encodeURIComponent(url)}`)).json();
      if (!d.success) return say(d.message, "error");
      setPage(d);
      setUrlInput(`/${d.url}`);
      setItems(d.faqs.length ? d.faqs.map((f) => ({ q: f.question, a: f.answer })) : []);
      setDirty(false);
    } catch (e) {
      say(e.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const change = (i, patch) => {
    setItems((list) => list.map((f, j) => (j === i ? { ...f, ...patch } : f)));
    setDirty(true);
  };
  const move = (i, dir) => {
    setItems((list) => {
      const next = [...list];
      const j = i + dir;
      if (j < 0 || j >= next.length) return list;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    setDirty(true);
  };
  const removeAt = (i) => {
    setItems((list) => list.filter((_, j) => j !== i));
    setDirty(true);
  };
  const add = () => {
    setItems((list) => [...list, blank()]);
    setDirty(true);
  };
  const copyCurrent = () => {
    setItems(page.current.map((f) => ({ q: f.q, a: f.a })));
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const d = await (
        await fetch("/api/admin/page_faqs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: page.url, items }) })
      ).json();
      if (!d.success) return say(d.message, "error");
      say(d.message);
      setDirty(false);
      await Promise.all([open(page.url), loadPages()]);
    } catch (e) {
      say(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const removeAll = async () => {
    setSaving(true);
    try {
      const d = await (await fetch(`/api/admin/page_faqs?url=${encodeURIComponent(page.url)}`, { method: "DELETE" })).json();
      say(d.message, d.success ? "success" : "error");
      if (d.success) {
        setDirty(false);
        await Promise.all([open(page.url), loadPages()]);
      }
    } catch (e) {
      say(e.message, "error");
    } finally {
      setSaving(false);
      setConfirmRemove(false);
    }
  };

  const shownPages = useMemo(() => {
    const f = clean(filter);
    return f ? pages.filter((p) => p.page_url.includes(f)) : pages;
  }, [pages, filter]);

  const custom = page?.faqs?.length > 0;

  return (
    <>
      <PageHead eyebrow="Content" title="Page FAQs" subtitle="FAQs shown on service pages, managed per page URL." count={pages.length} countLabel="pages with custom FAQs" />

      <FormCard className="mb-4">
        <div className="adm-note-box">
          <Info size={16} />
          <div>
            Open a service page URL — <code>/city/category</code> like <code>/delhi/ac</code> or <code>/city/brand/category</code> like{" "}
            <code>/delhi/samsung/ac</code> (a full link works too). If you save FAQs for a page, it shows <strong>exactly these</strong> (in this
            order) and its Google FAQ schema is built from them. Pages without custom FAQs keep showing their current ones. Use{" "}
            <strong>Copy current FAQs</strong> to start from what the page shows today.
          </div>
        </div>

        <div className="adm-formactions" style={{ gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 320px" }}>
            <Field label="Page URL">
              <Input value={urlInput} placeholder="/delhi/ac" onChange={(e) => setUrlInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && open(urlInput)} />
            </Field>
          </div>
          <Button variant="primary" disabled={!clean(urlInput) || loading} onClick={() => open(urlInput)}>
            {loading ? "Opening…" : "Open"}
          </Button>
        </div>
      </FormCard>

      {page && (
        <FormCard className="mb-4">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 12 }}>
            <SectionTitle>
              FAQs for <code>/{page.url}</code>
            </SectionTitle>
            {custom ? <Badge tone="ok">Custom FAQs · {page.faqs.length}</Badge> : <Badge tone="off">Using default FAQs</Badge>}
            {!page.exists && <Badge tone="warn">Page doesn&apos;t exist yet (404)</Badge>}
            {page.exists && (
              <a href={`/${page.url}#faq`} target="_blank" rel="noreferrer" className="adm-btn adm-btn-ghost adm-btn-sm" style={{ marginLeft: "auto" }}>
                View page <ExternalLink size={13} />
              </a>
            )}
          </div>

          {page.tableMissing && (
            <FieldNote tone="err">The FAQs table isn&apos;t set up yet, so saving will fail. Run: node scripts/run-migrations.mjs --commit</FieldNote>
          )}
          {!page.exists && (
            <FieldNote tone="hint">
              You can still save FAQs now — they show as soon as the page goes live (e.g. when a partner picks this locality).
            </FieldNote>
          )}

          {!custom && page.current.length > 0 && items.length === 0 && (
            <div className="adm-card" style={{ padding: 12, marginBottom: 12 }}>
              <p style={{ fontWeight: 600, marginBottom: 6 }}>This page shows these {page.current.length} FAQs today:</p>
              <ol style={{ paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
                {page.current.map((f, i) => (
                  <li key={i}>{f.q}</li>
                ))}
              </ol>
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <Button variant="primary" size="sm" onClick={copyCurrent}>
                  <Copy size={14} /> Copy current FAQs to edit
                </Button>
                <Button size="sm" onClick={add}>
                  <Plus size={14} /> Start from scratch
                </Button>
              </div>
            </div>
          )}

          {items.map((f, i) => (
            <div key={i} className="adm-card" style={{ padding: 12, marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                <b style={{ fontSize: 13 }}>FAQ #{i + 1}</b>
                <span style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
                  <button className="adm-iconbtn" style={{ width: 28, height: 28 }} aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp size={14} />
                  </button>
                  <button className="adm-iconbtn" style={{ width: 28, height: 28 }} aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown size={14} />
                  </button>
                  <button className="adm-iconbtn" style={{ width: 28, height: 28 }} aria-label="Remove" onClick={() => removeAt(i)}>
                    <Trash2 size={14} />
                  </button>
                </span>
              </div>
              <Field label="Question">
                <Input value={f.q} placeholder="e.g. What are the AC service charges in Delhi?" onChange={(e) => change(i, { q: e.target.value })} />
              </Field>
              <Field label="Answer">
                <Textarea rows={3} value={f.a} placeholder="The answer shown when the question is opened…" onChange={(e) => change(i, { a: e.target.value })} />
              </Field>
            </div>
          ))}

          {(items.length > 0 || custom) && (
            <div className="adm-formactions" style={{ gap: 8, flexWrap: "wrap" }}>
              <Button onClick={add}>
                <Plus size={15} /> Add FAQ
              </Button>
              <Button variant="primary" disabled={saving || !dirty || !items.length} onClick={save}>
                {saving ? "Saving…" : `Save ${items.length} FAQ(s)`}
              </Button>
              {custom && (
                <Button variant="danger" disabled={saving} onClick={() => setConfirmRemove(true)} style={{ marginLeft: "auto" }}>
                  Remove all (use default FAQs)
                </Button>
              )}
            </div>
          )}
          {dirty && <FieldNote tone="hint">Unsaved changes.</FieldNote>}
        </FormCard>
      )}

      <FormCard>
        <SectionTitle>Pages with custom FAQs</SectionTitle>
        <div style={{ marginBottom: 10 }}>
          <SearchInput placeholder="Filter by URL" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        {shownPages.length === 0 ? (
          <p className="col-muted">No pages yet. Open a URL above and save its FAQs.</p>
        ) : (
          <table className="adm-table">
            <thead>
              <tr>
                <th>Page URL</th>
                <th style={{ width: 90 }}>FAQs</th>
                <th style={{ width: 120 }}></th>
              </tr>
            </thead>
            <tbody>
              {shownPages.map((p) => (
                <tr key={p.page_url}>
                  <td className="adm-mono">
                    <a href={`${SITE}/${p.page_url}`} target="_blank" rel="noreferrer" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                      /{p.page_url} <ExternalLink size={12} />
                    </a>
                  </td>
                  <td>{p.total}</td>
                  <td>
                    <Button size="sm" onClick={() => open(p.page_url)}>
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </FormCard>

      {confirmRemove && (
        <ConfirmDialog
          title="Remove all custom FAQs?"
          message={`/${page.url} will go back to showing its default FAQs.`}
          confirmLabel={saving ? "Removing…" : "Yes, remove"}
          saving={saving}
          tone="danger"
          onCancel={() => setConfirmRemove(false)}
          onConfirm={removeAll}
        />
      )}

      <Toast toast={toast} />
    </>
  );
}
