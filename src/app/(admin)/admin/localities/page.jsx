"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Info, ExternalLink, Plus } from "lucide-react";
import {
  PageHead,
  FormCard,
  Field,
  Input,
  Select,
  Textarea,
  Button,
  FieldNote,
  SectionTitle,
  StatusBadge,
  Badge,
  EditButton,
  TableState,
  ConfirmDialog,
  Modal,
  Toast,
  SearchInput,
} from "@/app/(admin)/admin/components/AdminUI";

async function call(url, method = "GET", body) {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => null);
  if (!json?.success) {
    const err = new Error(json?.error?.message || json?.message || "Request failed.");
    err.fields = json?.error?.fields || {};
    throw err;
  }
  return json.data;
}

/** Search box over main cities (not localities). */
function CitySearch({ value, onPick }) {
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState([]);
  const t = useRef(null);
  useEffect(() => {
    clearTimeout(t.current);
    if (q.trim().length < 2) return setOpts([]);
    t.current = setTimeout(() => call(`/api/admin/localities?search=${encodeURIComponent(q.trim())}`).then(setOpts).catch(() => setOpts([])), 300);
  }, [q]);

  if (value) {
    return (
      <Button onClick={() => onPick(null)}>
        {value.city_name} <span className="col-muted">/{value.city_url}</span> ✕
      </Button>
    );
  }
  return (
    <div style={{ position: "relative" }}>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a city, e.g. Gurgaon" autoFocus />
      {opts.length > 0 && (
        <ul className="adm-card" style={{ position: "absolute", zIndex: 30, width: "100%", maxHeight: 280, overflow: "auto", padding: 4 }}>
          {opts.map((c) => (
            <li key={c.id}>
              <button
                className="adm-btn adm-btn-ghost adm-btn-sm"
                style={{ width: "100%", justifyContent: "flex-start" }}
                onClick={() => {
                  onPick(c);
                  setQ("");
                  setOpts([]);
                }}
              >
                {c.city_name}{" "}
                <span className="col-muted">
                  · {c.state || "—"} · {c.locality_count} localities
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function LocalitiesPage() {
  const [city, setCity] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState("");
  const [names, setNames] = useState("");
  const [result, setResult] = useState(null);
  const [editing, setEditing] = useState(null);
  const [errors, setErrors] = useState({});
  const [deleting, setDeleting] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);

  const say = (message, type = "success") => setToast({ type, message });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const load = useCallback(async () => {
    if (!city) return setRows([]);
    setLoading(true);
    try {
      setRows((await call(`/api/admin/localities?parentId=${city.id}`)).localities);
    } catch (e) {
      say(e.message, "error");
    } finally {
      setLoading(false);
    }
  }, [city]);

  useEffect(() => {
    setResult(null);
    setFilter("");
    load();
  }, [load]);

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f ? rows.filter((r) => r.city_name.toLowerCase().includes(f) || r.city_url.includes(f)) : rows;
  }, [rows, filter]);

  const totals = useMemo(() => ({ pages: rows.filter((r) => r.pages > 0).length, partners: rows.filter((r) => r.partners > 0).length }), [rows]);

  const add = async () => {
    setSaving(true);
    try {
      const d = await call("/api/admin/localities", "POST", { parent_city_id: city.id, names });
      setResult(d);
      if (d.added.length) setNames("");
      say(d.added.length ? `${d.added.length} locality(s) added.` : "Nothing added — see the notes below.", d.added.length ? "success" : "error");
      load();
    } catch (e) {
      say(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      await call("/api/admin/localities", "PUT", { id: editing.id, city_name: editing.city_name, city_url: editing.city_url, status: editing.status });
      say("Locality updated.");
      setEditing(null);
      load();
    } catch (e) {
      setErrors(e.fields || {});
      say(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setSaving(true);
    try {
      await call(`/api/admin/localities?id=${deleting.id}`, "DELETE");
      say("Locality deleted.");
      load();
    } catch (e) {
      say(e.message, "error");
    } finally {
      setSaving(false);
      setDeleting(null);
    }
  };

  return (
    <>
      <PageHead
        eyebrow="Catalogue"
        title="Localities"
        subtitle="Add and manage the localities (areas) of any city."
        count={city ? rows.length : undefined}
        countLabel={city ? `localities in ${city.city_name}` : undefined}
      />

      <FormCard className="mb-4">
        <div className="adm-note-box">
          <Info size={16} />
          <div>
            Pick a city to see its localities. A new locality gets the URL <code>/{"{locality}-{city}"}</code>, e.g.{" "}
            <code>/dlf-phase-1-gurgaon</code>. Its pages (<code>/dlf-phase-1-gurgaon/ac</code> etc.) are created automatically
            only when a partner selects it — until then the URL stays a 404 and nothing goes to the sitemap. Partners see the
            new locality in their locality list straight away. URL change, hide and delete are allowed only while nothing uses
            the locality, so live pages and partner coverage never break.
          </div>
        </div>

        <Field label="City">
          <CitySearch value={city} onPick={setCity} />
        </Field>
      </FormCard>

      {city && (
        <>
          <FormCard className="mb-4">
            <SectionTitle>Add localities to {city.city_name}</SectionTitle>
            <Field label="Locality names — one per line (or comma separated)">
              <Textarea rows={4} value={names} onChange={(e) => setNames(e.target.value)} placeholder={"DLF Phase 1\nSohna Road\nGolf Course Road"} />
              <FieldNote tone="hint">Up to 300 at once. Names that would repeat an existing URL are skipped and listed.</FieldNote>
            </Field>
            <div className="adm-formactions">
              <Button variant="primary" disabled={!names.trim() || saving} onClick={add}>
                <Plus size={15} /> {saving ? "Adding…" : "Add localities"}
              </Button>
            </div>
            {result && (result.added.length > 0 || result.skipped.length > 0) && (
              <div style={{ marginTop: 10, fontSize: 13 }}>
                {result.added.length > 0 && (
                  <p>
                    <b>Added:</b> {result.added.map((a) => `${a.name} (/${a.slug})`).join(", ")}
                  </p>
                )}
                {result.skipped.length > 0 && (
                  <p style={{ color: "#b45309" }}>
                    <b>Skipped:</b> {result.skipped.join(", ")}
                  </p>
                )}
              </div>
            )}
          </FormCard>

          <FormCard>
            <div className="adm-formactions" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <div style={{ flex: "1 1 240px" }}>
                <SearchInput placeholder={`Filter localities of ${city.city_name}`} value={filter} onChange={(e) => setFilter(e.target.value)} />
              </div>
              <span className="col-muted" style={{ fontSize: 13 }}>
                {totals.pages} with pages · {totals.partners} with partners
              </span>
            </div>
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Locality</th>
                  <th>URL</th>
                  <th style={{ width: 90 }}>Partners</th>
                  <th style={{ width: 90 }}>Pages</th>
                  <th style={{ width: 90 }}>Status</th>
                  <th style={{ width: 130 }}></th>
                </tr>
              </thead>
              <tbody>
                {loading || !shown.length ? (
                  <TableState colSpan={6} loading={loading} emptyTitle="No localities" emptyHint={`Add the first locality of ${city.city_name} above.`} />
                ) : (
                  shown.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.city_name}
                        {r.kind !== "locality" && (
                          <>
                            {" "}
                            <Badge tone="off">older city page</Badge>
                          </>
                        )}
                      </td>
                      <td className="adm-mono">
                        {r.pages > 0 ? (
                          <a href={`/${r.city_url}`} target="_blank" rel="noreferrer" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                            /{r.city_url} <ExternalLink size={12} />
                          </a>
                        ) : (
                          `/${r.city_url}`
                        )}
                      </td>
                      <td>{r.partners}</td>
                      <td>{r.pages}</td>
                      <td>
                        <StatusBadge status={String(r.status)} />
                      </td>
                      <td>
                        <div className="adm-rowactions">
                          <EditButton
                            onClick={() => {
                              setErrors({});
                              setEditing({ ...r, status: String(r.status) });
                            }}
                          />
                          <Button size="sm" variant="danger" disabled={r.used || r.kind !== "locality"} title={r.used ? "In use — can't delete" : ""} onClick={() => setDeleting(r)}>
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </FormCard>
        </>
      )}

      {editing && (
        <Modal
          title={`Edit ${editing.city_name}`}
          onClose={() => setEditing(null)}
          footer={
            <>
              <Button onClick={() => setEditing(null)}>Cancel</Button>
              <Button variant="primary" disabled={saving} onClick={save}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </>
          }
        >
          <Field label="Name">
            <Input value={editing.city_name} onChange={(e) => setEditing({ ...editing, city_name: e.target.value })} />
            {errors.city_name && <FieldNote tone="err">{errors.city_name}</FieldNote>}
          </Field>
          <Field label="URL slug">
            <Input value={editing.city_url} disabled={editing.pages > 0} onChange={(e) => setEditing({ ...editing, city_url: e.target.value })} />
            {errors.city_url ? (
              <FieldNote tone="err">{errors.city_url}</FieldNote>
            ) : (
              <FieldNote tone="hint">{editing.pages > 0 ? "Locked — this locality has live pages." : "Lowercase words joined by hyphens."}</FieldNote>
            )}
          </Field>
          <Field label="Status">
            <Select value={editing.status} disabled={editing.used && editing.status === "1"} onChange={(e) => setEditing({ ...editing, status: e.target.value })}>
              <option value="1">Active</option>
              <option value="0">Hidden</option>
            </Select>
            <FieldNote tone="hint">
              {editing.used && editing.status === "1" ? "In use by partners, leads or pages — can't be hidden." : "Hidden localities don't appear in the partner locality list."}
            </FieldNote>
          </Field>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete this locality?"
          message={`${deleting.city_name} (/${deleting.city_url}) will be removed from ${city?.city_name}. Nothing uses it yet.`}
          confirmLabel={saving ? "Deleting…" : "Yes, delete"}
          saving={saving}
          tone="danger"
          onCancel={() => setDeleting(null)}
          onConfirm={remove}
        />
      )}

      <Toast toast={toast} />
    </>
  );
}
