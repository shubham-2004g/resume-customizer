import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";

const API_URL = "https://resume-customizer-e72u.onrender.com";
const MAX_SIZE = 5 * 1024 * 1024;
const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

type Resume = {
  name: string;
  contact: string;
  summary: string;
  skills: string[];
  matching_skills: string[];
  missing_keywords: string[];
  experience: { title: string; bullets: { original: string; rewritten: string }[] }[];
  education: string[];
  certifications: string[];
  match_score: number;
};

type PickedFile = { uri: string; name: string; size: number; mimeType: string };

// Plain requests with a time limit (used to wake the server).
async function fetchWithTimeout(url: string, options: RequestInit, ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Uploads a form with React Native's own XMLHttpRequest, which supports file parts.
function postForm(
  url: string,
  body: FormData,
  ms: number,
): Promise<{ ok: boolean; status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.timeout = ms;
    xhr.onload = () =>
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, text: xhr.responseText });
    xhr.onerror = () => reject(new Error("Network request failed"));
    xhr.ontimeout = () => reject(new Error("Request timed out"));
    xhr.send(body as any);
  });
}

// Makes text safe to put inside HTML.
function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Builds the resume as simple HTML, which expo-print turns into a PDF.
function resumeToHtml(r: Resume) {
  const experience = r.experience
    .map(
      (e) =>
        `<h3>${esc(e.title)}</h3><ul>${e.bullets.map((b) => `<li>${esc(b.rewritten)}</li>`).join("")}</ul>`,
    )
    .join("");
  const list = (title: string, items: string[]) =>
    items.length ? `<h2>${title}</h2><ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : "";
  return `<html><body style="font-family: Arial, sans-serif; font-size: 12px; padding: 24px; color: #111">
    <h1 style="margin-bottom: 2px">${esc(r.name)}</h1>
    <p style="margin-top: 0">${esc(r.contact)}</p>
    <h2>Summary</h2><p>${esc(r.summary)}</p>
    <h2>Skills</h2><p>${esc(r.skills.join(", "))}</p>
    <h2>Experience and Projects</h2>${experience}
    ${list("Education", r.education)}
    ${list("Certifications", r.certifications)}
  </body></html>`;
}

// Builds a Word document with the same content as the PDF.
function resumeToDocx(r: Resume) {
  const children: Paragraph[] = [
    new Paragraph({ text: r.name, heading: HeadingLevel.TITLE }),
    new Paragraph({ text: r.contact }),
    new Paragraph({ text: "Summary", heading: HeadingLevel.HEADING_1 }),
    new Paragraph({ text: r.summary }),
    new Paragraph({ text: "Skills", heading: HeadingLevel.HEADING_1 }),
    new Paragraph({ text: r.skills.join(", ") }),
    new Paragraph({ text: "Experience and Projects", heading: HeadingLevel.HEADING_1 }),
  ];
  for (const entry of r.experience) {
    children.push(new Paragraph({ text: entry.title, heading: HeadingLevel.HEADING_2 }));
    for (const b of entry.bullets) {
      children.push(new Paragraph({ text: b.rewritten, bullet: { level: 0 } }));
    }
  }
  const extra: [string, string[]][] = [
    ["Education", r.education],
    ["Certifications", r.certifications],
  ];
  for (const [title, items] of extra) {
    if (items.length === 0) continue;
    children.push(new Paragraph({ text: title, heading: HeadingLevel.HEADING_1 }));
    for (const item of items) {
      children.push(new Paragraph({ text: item, bullet: { level: 0 } }));
    }
  }
  return new Document({ sections: [{ children }] });
}

export default function App() {
  const [jd, setJd] = useState("");
  const [file, setFile] = useState<PickedFile | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Resume | null>(null);
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState("");

  async function pickFile() {
    setError("");
    const res = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", DOCX_TYPE],
      copyToCacheDirectory: true,
    });
    if (res.canceled) return;
    const picked = res.assets[0];
    const lower = picked.name.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
      setError("Please choose a PDF or DOCX file.");
      return;
    }
    if (picked.size && picked.size > MAX_SIZE) {
      setError("File is too large. The limit is 5 MB.");
      return;
    }
    setFile({
      uri: picked.uri,
      name: picked.name,
      size: picked.size ?? 0,
      mimeType: picked.mimeType ?? "application/octet-stream",
    });
  }

  async function wakeServer() {
    try {
      await fetchWithTimeout(`${API_URL}/health`, {}, 90000);
    } catch (e) {
      // ignore: the real request below will report any problem
    }
  }

  function readJson(text: string): any {
    try {
      return JSON.parse(text);
    } catch (e) {
      return null;
    }
  }

  async function submit() {
    setError("");
    if (jd.trim().length < 50) {
      setError("Please paste a longer job description (at least 50 characters).");
      return;
    }
    if (!file) {
      setError("Please choose your resume (PDF or DOCX).");
      return;
    }

    setLoading(true);
    setResult(null);
    try {
      setStatus("Waking up the server...");
      await wakeServer();

      setStatus("Customizing your resume. This can take up to a minute...");
      const body = new FormData();
      body.append("file", { uri: file.uri, name: file.name, type: file.mimeType } as any);
      body.append("job_description", jd);

      const res = await postForm(`${API_URL}/customize`, body, 150000);
      const data = readJson(res.text);

      if (res.ok === false) {
        const detail = data && typeof data.detail === "string" ? data.detail : "";
        setError(detail || `Server error (${res.status}). Please try again in a minute.`);
        return;
      }
      if (data === null) {
        setError("The server sent an unexpected response. Please try again.");
        return;
      }
      setResult(data as Resume);
    } catch (e) {
      setError(`Could not reach the server. (${String(e)})`);
    } finally {
      setStatus("");
      setLoading(false);
    }
  }

  // Creates a PDF file and opens the phone's save / share menu.
  async function downloadPdf() {
    if (!result) return;
    setError("");
    setBusy("pdf");
    try {
      const { uri } = await Print.printToFileAsync({ html: resumeToHtml(result) });
      await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: "Save or share your resume" });
    } catch (e) {
      setError(`Could not create the PDF. (${String(e)})`);
    } finally {
      setBusy("");
    }
  }

  // Creates a DOCX file and opens the phone's save / share menu.
  async function downloadDocx() {
    if (!result) return;
    setError("");
    setBusy("docx");
    try {
      const base64 = await Packer.toBase64String(resumeToDocx(result));
      // Turn the base64 text into raw bytes so it can be saved as a file.
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

      const out = new File(Paths.cache, "customized-resume.docx");
      out.create({ overwrite: true });
      out.write(bytes);
      await Sharing.shareAsync(out.uri, { mimeType: DOCX_TYPE, dialogTitle: "Save or share your resume" });
    } catch (e) {
      setError(`Could not create the DOCX. (${String(e)})`);
    } finally {
      setBusy("");
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <StatusBar style="dark" />
      <Text style={styles.title}>Resume Customizer</Text>
      <Text style={styles.subtitle}>Tailor your resume to any job, without adding anything untrue.</Text>

      <View style={styles.card}>
        <Text style={styles.label}>1. Job description</Text>
        <TextInput
          style={styles.input}
          multiline
          placeholder="Paste the full job description here..."
          value={jd}
          onChangeText={setJd}
          maxLength={10000}
          textAlignVertical="top"
        />
        <Text style={styles.counter}>{jd.length} / 10000</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>2. Your resume</Text>
        <Pressable style={styles.drop} onPress={pickFile}>
          {file ? (
            <>
              <Text style={styles.fileName}>{file.name}</Text>
              <Text style={styles.hint}>{(file.size / 1024).toFixed(1)} KB · tap to change</Text>
            </>
          ) : (
            <>
              <Text style={styles.fileName}>Tap to choose your resume</Text>
              <Text style={styles.hint}>PDF or DOCX, up to 5 MB</Text>
            </>
          )}
        </Pressable>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable style={[styles.button, loading && { opacity: 0.6 }]} onPress={submit} disabled={loading}>
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Customize my resume</Text>}
      </Pressable>
      {loading && status ? <Text style={styles.hint}>{status}</Text> : null}

      {result ? (
        <View style={{ marginTop: 24 }}>
          <View style={[styles.card, { alignItems: "center" }]}>
            <Text style={styles.score}>{result.match_score}%</Text>
            <Text style={styles.hint}>Keyword match score</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Matching skills</Text>
            <View style={styles.tags}>
              {result.matching_skills.map((s) => (
                <Text key={s} style={[styles.tag, styles.green]}>{s}</Text>
              ))}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Missing keywords</Text>
            <View style={styles.tags}>
              {result.missing_keywords.map((s) => (
                <Text key={s} style={[styles.tag, styles.amber]}>{s}</Text>
              ))}
            </View>
            <Text style={styles.hint}>Add these only if you really have the skill.</Text>
          </View>

          <View style={[styles.card, styles.row]}>
            <Text style={styles.label}>Compare with original</Text>
            <Switch value={compare} onValueChange={setCompare} />
          </View>

          <View style={styles.actions}>
            <Pressable style={[styles.dark, busy === "pdf" && { opacity: 0.6 }]} onPress={downloadPdf} disabled={busy !== ""}>
              {busy === "pdf" ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Download PDF</Text>}
            </Pressable>
            <Pressable style={[styles.light, busy === "docx" && { opacity: 0.6 }]} onPress={downloadDocx} disabled={busy !== ""}>
              {busy === "docx" ? <ActivityIndicator color="#0f172a" /> : <Text style={styles.lightText}>Download DOCX</Text>}
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.resumeName}>{result.name}</Text>
            <Text style={styles.hint}>{result.contact}</Text>

            <Text style={styles.heading}>Summary</Text>
            <Text style={styles.body}>{result.summary}</Text>

            <Text style={styles.heading}>Skills</Text>
            <Text style={styles.body}>{result.skills.join(", ")}</Text>

            <Text style={styles.heading}>Experience and Projects</Text>
            {result.experience.map((entry, n) => (
              <View key={`${entry.title}-${n}`} style={{ marginBottom: 10 }}>
                <Text style={styles.subheading}>{entry.title}</Text>
                {entry.bullets.map((b, i) => (
                  <View key={i} style={{ marginTop: 4 }}>
                    <Text style={styles.body}>• {b.rewritten}</Text>
                    {compare ? <Text style={styles.original}>Original: {b.original}</Text> : null}
                  </View>
                ))}
              </View>
            ))}

            {result.education.length > 0 ? <Text style={styles.heading}>Education</Text> : null}
            {result.education.map((e, i) => (
              <Text key={i} style={styles.body}>• {e}</Text>
            ))}

            {result.certifications.length > 0 ? <Text style={styles.heading}>Certifications</Text> : null}
            {result.certifications.map((c, i) => (
              <Text key={i} style={styles.body}>• {c}</Text>
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f8fafc" },
  content: { padding: 16, paddingTop: 56, paddingBottom: 48 },
  title: { fontSize: 28, fontWeight: "800", color: "#0f172a", textAlign: "center" },
  subtitle: { fontSize: 14, color: "#475569", textAlign: "center", marginTop: 6, marginBottom: 20 },
  card: { backgroundColor: "#fff", borderRadius: 14, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: "#e2e8f0" },
  label: { fontSize: 16, fontWeight: "700", color: "#0f172a", marginBottom: 8 },
  input: { minHeight: 140, borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 10, padding: 10, fontSize: 14, color: "#0f172a" },
  counter: { textAlign: "right", fontSize: 12, color: "#64748b", marginTop: 6 },
  drop: { borderWidth: 2, borderStyle: "dashed", borderColor: "#a5b4fc", borderRadius: 12, padding: 24, alignItems: "center", backgroundColor: "#eef2ff" },
  fileName: { fontSize: 15, fontWeight: "700", color: "#0f172a", textAlign: "center" },
  hint: { fontSize: 12, color: "#64748b", marginTop: 4, textAlign: "center" },
  error: { backgroundColor: "#fef2f2", color: "#b91c1c", padding: 12, borderRadius: 10, marginBottom: 12, fontSize: 14 },
  button: { backgroundColor: "#4f46e5", borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  actions: { flexDirection: "row", gap: 10, marginBottom: 14 },
  dark: { flex: 1, backgroundColor: "#0f172a", borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  light: { flex: 1, backgroundColor: "#fff", borderRadius: 12, paddingVertical: 14, alignItems: "center", borderWidth: 1, borderColor: "#cbd5e1" },
  lightText: { color: "#0f172a", fontSize: 15, fontWeight: "700" },
  score: { fontSize: 44, fontWeight: "800", color: "#4f46e5" },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, fontSize: 13, overflow: "hidden" },
  green: { backgroundColor: "#dcfce7", color: "#166534" },
  amber: { backgroundColor: "#fef3c7", color: "#92400e" },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  resumeName: { fontSize: 20, fontWeight: "800", color: "#0f172a" },
  heading: { fontSize: 15, fontWeight: "800", color: "#0f172a", marginTop: 14, marginBottom: 4 },
  subheading: { fontSize: 14, fontWeight: "700", color: "#1e293b" },
  body: { fontSize: 14, color: "#1e293b", lineHeight: 20 },
  original: { fontSize: 12, color: "#64748b", fontStyle: "italic", marginTop: 2 },
});