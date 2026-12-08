"use client";

import { useCallback, useEffect, useState } from "react";
import { Info, ExternalLink, Plus, ArrowUp, ArrowDown, Trash2, Copy } from "lucide-react";
import { PageHead, FormCard, Field, Input, Textarea, Button, FieldNote, SectionTitle, Badge, ConfirmDialog, Toast } from "@/app/(admin)/admin/components/AdminUI";

const blank = () => ({ q: "", a: "" });

/** Home page FAQs. Service pages keep the FAQs from their own content. */
export default function HomeFaqsPage() {
  const [page, setPage] = useState(null); // { faqs, current, tableMissing }
  const [items, setItems] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [toast, setToast] = useState(null);

  const say = (message, type = "success") => setToast({ type, message });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const load = useCallback(async () => {
    try {
      const d = await (await fetch("/api/admin/page_faqs")).json();
      if (!d.success) return say(d.message, "error");
      setPage(d);
      setItems(d.faqs.map((f) => ({ q: f.question, a: f.answer })));
      setDirty(false);
    } catch (e) {
      say(e.message, "error");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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
      const d = await (await fetch("/api/admin/page_faqs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) })).json();
      if (!d.success) return say(d.message, "error");
      say(d.message);
      await load();
    } catch (e) {
      say(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const removeAll = async () => {
    setSaving(true);
    try {
      const d = await (await fetch("/api/admin/page_faqs", { method: "DELETE" })).json();
      say(d.message, d.success ? "success" : "error");
      if (d.success) await load();
    } catch (e) {
      say(e.message, "error");
    } finally {
      setSaving(false);
      setConfirmRemove(false);
    }
  };

  const custom = page?.faqs?.length > 0;

  return (
    <>
      <PageHead eyebrow="Content" title="Home FAQs" subtitle="The FAQs shown on the home page." />

      <FormCard className="mb-4">
        <div className="adm-note-box">
          <Info size={16} />
          <div>
            Saved FAQs replace the home page FAQs (in this order), and the home page Google FAQ schema is built from them. Use{" "}
            <strong>Copy current FAQs</strong> to start from what the home page shows today. Service pages keep the FAQs from their own content.
          </div>
        </div>
      </FormCard>

      {page && (
        <FormCard className="mb-4">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 12 }}>
            <SectionTitle>Home page FAQs</SectionTitle>
            {custom ? <Badge tone="ok">Custom FAQs · {page.faqs.length}</Badge> : <Badge tone="off">Using default FAQs</Badge>}
            <a href="/#home-faq" target="_blank" rel="noreferrer" className="adm-btn adm-btn-ghost adm-btn-sm" style={{ marginLeft: "auto" }}>
              View home page <ExternalLink size={13} />
            </a>
          </div>

          {page.tableMissing && <FieldNote tone="err">The FAQs table isn&apos;t set up yet, so saving will fail. Run: node scripts/run-migrations.mjs --commit</FieldNote>}

          {!custom && items.length === 0 && (
            <div className="adm-card" style={{ padding: 12, marginBottom: 12 }}>
              <p style={{ fontWeight: 600, marginBottom: 6 }}>The home page shows these {page.current.length} FAQs today:</p>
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
                <Input value={f.q} placeholder="e.g. How can I book a service?" onChange={(e) => change(i, { q: e.target.value })} />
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

      {confirmRemove && (
        <ConfirmDialog
          title="Remove all custom FAQs?"
          message="The home page will go back to showing its default FAQs."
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
