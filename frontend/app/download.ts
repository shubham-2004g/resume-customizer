import { Document, HeadingLevel, Packer, Paragraph } from "docx";
import { jsPDF } from "jspdf";

export type Resume = {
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

type Line = { text: string; type: "title" | "heading" | "subheading" | "text" | "bullet" };

// One list of lines is shared by both formats, so PDF and DOCX always match.
function toLines(r: Resume): Line[] {
  const lines: Line[] = [
    { text: r.name, type: "title" },
    { text: r.contact, type: "text" },
    { text: "Summary", type: "heading" },
    { text: r.summary, type: "text" },
    { text: "Skills", type: "heading" },
    { text: r.skills.join(", "), type: "text" },
    { text: "Experience and Projects", type: "heading" },
  ];
  for (const entry of r.experience) {
    lines.push({ text: entry.title, type: "subheading" });
    for (const b of entry.bullets) lines.push({ text: b.rewritten, type: "bullet" });
  }
  for (const [title, items] of [["Education", r.education], ["Certifications", r.certifications]] as const) {
    if (!items.length) continue;
    lines.push({ text: title, type: "heading" });
    for (const item of items) lines.push({ text: item, type: "bullet" });
  }
  return lines;
}

// The built-in PDF font supports only basic characters.
const clean = (s: string) =>
  s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u20B9/g, "Rs ").replace(/\u2022/g, "-");

export function downloadPdf(resume: Resume) {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  let y = 18;
  for (const { text, type } of toLines(resume)) {
    const size = type === "title" ? 18 : type === "heading" ? 12 : 10;
    const bold = type === "title" || type === "heading" || type === "subheading";
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    if (type === "heading") y += 3;
    const indent = type === "bullet" ? 4 : 0;
    const wrapped: string[] = pdf.splitTextToSize(clean(text), 180 - indent);
    wrapped.forEach((part, i) => {
      if (y > 282) {
        pdf.addPage();
        y = 18;
      }
      if (type === "bullet" && i === 0) pdf.text("-", 15, y);
      pdf.text(part, 15 + indent, y);
      y += size * 0.5;
    });
    y += 1;
  }
  pdf.save("customized-resume.pdf");
}

export async function downloadDocx(resume: Resume) {
  const heading = { title: HeadingLevel.TITLE, heading: HeadingLevel.HEADING_1, subheading: HeadingLevel.HEADING_2 };
  const children = toLines(resume).map(({ text, type }) =>
    type === "bullet"
      ? new Paragraph({ text, bullet: { level: 0 } })
      : new Paragraph({ text, heading: type === "text" ? undefined : heading[type] }),
  );
  const blob = await Packer.toBlob(new Document({ sections: [{ children }] }));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "customized-resume.docx";
  link.click();
  URL.revokeObjectURL(link.href);
}