// Copyright 2026 Viktor Shchelochkov
//
// SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
// Please see LICENSE files in the repository root for full details.

// Command matrix regenerates the generated sections of the parity specification's README.md; README.md explains its use.
package main

import (
	"bufio"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

var areaFiles = []string{
	"foundations.md",
	"chat-list.md",
	"timeline.md",
	"composer.md",
	"media.md",
	"stickers-gifs.md",
	"rooms-spaces-calls.md",
	"settings.md",
	"accounts-security.md",
	"notifications-desktop.md",
	"telegram.md",
	"data-protocol.md",
}

var otherFiles = []string{"README.md", "porting-guide.md", "research.md"}

const (
	readmeFile       = "README.md"
	portingGuideFile = "porting-guide.md"
)

var (
	headingPattern  = regexp.MustCompile(`^### (TL-([A-Z]{3})-(\d{3})) (\S.*)$`)
	priorityPattern = regexp.MustCompile(`^(P0|P1|P2|Desktop-only)\b`)
	mentionPattern  = regexp.MustCompile(`\bP[012]\b`)
	parityPattern   = regexp.MustCompile(`^Desktop (✓|☐|n/a) · Android (✓|☐|n/a) · iOS (✓|☐|n/a)$`)
	priorityClasses = []string{"P0", "P1", "P2", "Desktop-only"}
)

type entry struct {
	id          string
	number      int
	name        string
	file        string
	line        int
	priority    string
	also        []string
	desktop     string
	android     string
	ios         string
	sawPriority bool
	sawParity   bool
}

type area struct {
	title   string
	file    string
	prefix  string
	entries []entry
}

type problems []string

func (p *problems) add(file string, line int, format string, args ...any) {
	*p = append(*p, fmt.Sprintf("%s:%d: %s", file, line, fmt.Sprintf(format, args...)))
}

func main() {
	check := flag.Bool("check", false, "fail if README.md's generated sections are out of date instead of writing them")
	list := flag.Bool("list", false, "print every entry as ID, priority, parity and link, tab-separated")
	flag.Parse()

	dir := specDir()
	if flag.NArg() > 0 {
		dir = flag.Arg(0)
	}

	areas, errs := readAreas(dir)
	if len(errs) > 0 {
		fail(errs)
	}

	if *list {
		printList(areas)
		return
	}

	readmePath := filepath.Join(dir, readmeFile)
	readme, err := os.ReadFile(readmePath)
	if err != nil {
		fail(problems{err.Error()})
	}
	updated, err := replaceSection(string(readme), "areas", renderAreaTable(areas))
	if err == nil {
		updated, err = replaceSection(updated, "matrix", renderMatrix(areas))
	}
	if err != nil {
		fail(problems{fmt.Sprintf("%s: %v", readmeFile, err)})
	}

	errs = checkPortingGuide(dir, areas)

	if *check {
		if updated != string(readme) {
			errs = append(errs, readmeFile+": the generated sections are out of date; run go run parity/tools/matrix.go")
		}
	} else if updated != string(readme) {
		if err := os.WriteFile(readmePath, []byte(updated), 0o644); err != nil {
			fail(problems{err.Error()})
		}
	}
	if len(errs) > 0 {
		fail(errs)
	}
}

func specDir() string {
	_, source, _, ok := runtime.Caller(0)
	if !ok {
		return "."
	}
	return filepath.Dir(filepath.Dir(source))
}

func fail(errs problems) {
	for _, e := range errs {
		fmt.Fprintln(os.Stderr, e)
	}
	os.Exit(1)
}

func readAreas(dir string) ([]area, problems) {
	var errs problems
	files, err := filepath.Glob(filepath.Join(dir, "*.md"))
	if err != nil {
		return nil, problems{err.Error()}
	}
	for _, path := range files {
		name := filepath.Base(path)
		if !slices.Contains(areaFiles, name) && !slices.Contains(otherFiles, name) {
			errs = append(errs, name+": not a known area file; add it to areaFiles in tools/matrix.go")
		}
	}

	var areas []area
	seen := map[string]string{}
	for _, name := range areaFiles {
		a, fileErrs := readArea(filepath.Join(dir, name))
		errs = append(errs, fileErrs...)
		for _, e := range a.entries {
			if other, ok := seen[e.id]; ok {
				errs.add(name, e.line, "%s is already used in %s", e.id, other)
			}
			seen[e.id] = name
		}
		areas = append(areas, a)
	}
	return areas, errs
}

func readArea(path string) (area, problems) {
	name := filepath.Base(path)
	a := area{file: name}
	var errs problems

	f, err := os.Open(path)
	if err != nil {
		return a, problems{err.Error()}
	}
	defer f.Close()

	var current *entry
	var field string
	var fieldLine int
	var fieldText []string
	finishField := func() {
		if current == nil || field == "" {
			field = ""
			return
		}
		text := strings.Join(fieldText, " ")
		switch field {
		case "priority":
			applyPriority(current, text, name, fieldLine, &errs)
		case "parity":
			applyParity(current, text, name, fieldLine, &errs)
		}
		field = ""
	}
	finishEntry := func() {
		finishField()
		if current == nil {
			return
		}
		if !current.sawPriority {
			errs.add(name, current.line, "%s has no **Priority:** line", current.id)
		}
		if !current.sawParity {
			errs.add(name, current.line, "%s has no **Parity:** line", current.id)
		}
		a.entries = append(a.entries, *current)
		current = nil
	}

	scanner := bufio.NewScanner(f)
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	lineNumber := 0
	inFence := false
	for scanner.Scan() {
		line := scanner.Text()
		lineNumber++
		if strings.HasPrefix(strings.TrimSpace(line), "```") {
			inFence = !inFence
			finishField()
			continue
		}
		if inFence {
			continue
		}
		switch {
		case strings.HasPrefix(line, "# ") && a.title == "":
			a.title = strings.TrimSpace(line[2:])
		case strings.HasPrefix(line, "### "):
			finishEntry()
			m := headingPattern.FindStringSubmatch(line)
			if m == nil {
				errs.add(name, lineNumber, "heading is not \"### TL-XXX-NNN Name\": %s", line)
				continue
			}
			number, _ := strconv.Atoi(m[3])
			current = &entry{id: m[1], number: number, name: strings.TrimSpace(m[4]), file: name, line: lineNumber}
			if a.prefix == "" {
				a.prefix = m[2]
			} else if a.prefix != m[2] {
				errs.add(name, lineNumber, "%s doesn't use this file's prefix TL-%s", m[1], a.prefix)
			}
			if n := len(a.entries); n > 0 && a.entries[n-1].number >= number {
				errs.add(name, lineNumber, "%s comes after %s; keep IDs in ascending order", m[1], a.entries[n-1].id)
			}
		case strings.HasPrefix(line, "**Priority:**"):
			finishField()
			if current == nil {
				continue
			}
			if current.sawPriority {
				errs.add(name, lineNumber, "%s has a second **Priority:** line", current.id)
			}
			current.sawPriority = true
			field, fieldLine = "priority", lineNumber
			fieldText = []string{strings.TrimSpace(strings.TrimPrefix(line, "**Priority:**"))}
		case strings.HasPrefix(line, "**Parity:**"):
			finishField()
			if current == nil {
				continue
			}
			if current.sawParity {
				errs.add(name, lineNumber, "%s has a second **Parity:** line", current.id)
			}
			current.sawParity = true
			field, fieldLine = "parity", lineNumber
			fieldText = []string{strings.TrimSpace(strings.TrimPrefix(line, "**Parity:**"))}
		case strings.TrimSpace(line) == "" || strings.HasPrefix(line, "**"):
			finishField()
		default:
			if field != "" {
				fieldText = append(fieldText, strings.TrimSpace(line))
			}
		}
	}
	finishEntry()
	if err := scanner.Err(); err != nil {
		errs = append(errs, fmt.Sprintf("%s: %v", name, err))
	}
	if a.title == "" {
		errs.add(name, 1, "no \"# \" title")
	}
	if len(a.entries) == 0 {
		errs.add(name, 1, "no entries")
	}
	return a, errs
}

func applyPriority(e *entry, text, file string, line int, errs *problems) {
	m := priorityPattern.FindString(text)
	if m == "" {
		errs.add(file, line, "%s: priority must start with P0, P1, P2 or Desktop-only: %s", e.id, text)
		return
	}
	e.priority = m
	for _, mention := range mentionPattern.FindAllString(text[len(m):], -1) {
		if mention != m && !slices.Contains(e.also, mention) {
			e.also = append(e.also, mention)
		}
	}
	slices.Sort(e.also)
}

func applyParity(e *entry, text, file string, line int, errs *problems) {
	m := parityPattern.FindStringSubmatch(text)
	if m == nil {
		errs.add(file, line, "%s: parity must read \"Desktop ✓ · Android ☐ · iOS ☐\" with ✓, ☐ or n/a: %s", e.id, text)
		return
	}
	e.desktop, e.android, e.ios = m[1], m[2], m[3]
}

func (e entry) priorityLabel() string {
	if len(e.also) == 0 {
		return e.priority
	}
	return e.priority + " (also " + strings.Join(e.also, ", ") + ")"
}

func (e entry) hasP0() bool {
	return e.priority == "P0" || slices.Contains(e.also, "P0")
}

// GitHub's heading IDs, which TELEMENT.md's own links use.
func (e entry) anchor() string {
	text := strings.ToLower(strings.ReplaceAll(e.id+" "+e.name, "`", ""))
	var b strings.Builder
	for _, r := range text {
		switch {
		case r == ' ':
			b.WriteRune('-')
		case r == '-' || unicode.IsLetter(r) || unicode.IsNumber(r) || unicode.In(r, unicode.M, unicode.Pc):
			b.WriteRune(r)
		}
	}
	return b.String()
}

func (e entry) link() string {
	return e.file + "#" + e.anchor()
}

func (a area) nextID() string {
	last := a.entries[len(a.entries)-1].number
	return fmt.Sprintf("TL-%s-%03d", a.prefix, last+1)
}

func shipped(entries []entry, status func(entry) string) string {
	done, total := 0, 0
	for _, e := range entries {
		switch status(e) {
		case "✓":
			done++
			total++
		case "☐":
			total++
		}
	}
	return fmt.Sprintf("%d/%d", done, total)
}

func android(e entry) string { return e.android }
func ios(e entry) string     { return e.ios }

func renderAreaTable(areas []area) string {
	header := []string{"Area", "File", "Entries", "P0", "Partly P0", "P1", "P2", "Desktop-only", "Android", "iOS", "Next ID"}
	var rows [][]string
	var all []entry
	totals := map[string]int{}
	partlyTotal := 0
	for _, a := range areas {
		counts := map[string]int{}
		partly := 0
		for _, e := range a.entries {
			counts[e.priority]++
			if e.priority != "P0" && e.hasP0() {
				partly++
			}
		}
		for _, c := range priorityClasses {
			totals[c] += counts[c]
		}
		partlyTotal += partly
		all = append(all, a.entries...)
		rows = append(rows, []string{
			escapeCell(a.title),
			"[" + a.file + "](" + a.file + ")",
			strconv.Itoa(len(a.entries)),
			strconv.Itoa(counts["P0"]),
			strconv.Itoa(partly),
			strconv.Itoa(counts["P1"]),
			strconv.Itoa(counts["P2"]),
			strconv.Itoa(counts["Desktop-only"]),
			shipped(a.entries, android),
			shipped(a.entries, ios),
			a.nextID(),
		})
	}
	rows = append(rows, []string{
		"**Total**",
		"",
		"**" + strconv.Itoa(len(all)) + "**",
		"**" + strconv.Itoa(totals["P0"]) + "**",
		"**" + strconv.Itoa(partlyTotal) + "**",
		"**" + strconv.Itoa(totals["P1"]) + "**",
		"**" + strconv.Itoa(totals["P2"]) + "**",
		"**" + strconv.Itoa(totals["Desktop-only"]) + "**",
		"**" + shipped(all, android) + "**",
		"**" + shipped(all, ios) + "**",
		"",
	})
	return renderTable(header, rows)
}

func renderMatrix(areas []area) string {
	var b strings.Builder
	for i, a := range areas {
		if i > 0 {
			b.WriteString("\n")
		}
		fmt.Fprintf(&b, "### %s\n\n", a.title)
		fmt.Fprintf(&b, "[%s](%s), %d entries.\n\n", a.file, a.file, len(a.entries))
		var rows [][]string
		for _, e := range a.entries {
			rows = append(rows, []string{
				"[" + e.id + "](" + e.link() + ")",
				escapeCell(e.name),
				e.priorityLabel(),
				e.desktop,
				e.android,
				e.ios,
			})
		}
		b.WriteString(renderTable([]string{"ID", "Feature", "Priority", "Desktop", "Android", "iOS"}, rows))
	}
	return b.String()
}

func escapeCell(text string) string {
	return strings.ReplaceAll(text, "|", `\|`)
}

// Padded as oxfmt pads tables, so formatting the README leaves it unchanged.
func renderTable(header []string, rows [][]string) string {
	widths := make([]int, len(header))
	for i, h := range header {
		widths[i] = max(3, utf8.RuneCountInString(h))
	}
	for _, row := range rows {
		for i, cell := range row {
			widths[i] = max(widths[i], utf8.RuneCountInString(cell))
		}
	}
	var b strings.Builder
	writeRow := func(cells []string) {
		b.WriteString("|")
		for i, cell := range cells {
			b.WriteString(" " + cell + strings.Repeat(" ", widths[i]-utf8.RuneCountInString(cell)) + " |")
		}
		b.WriteString("\n")
	}
	writeRow(header)
	separator := make([]string, len(header))
	for i, w := range widths {
		separator[i] = strings.Repeat("-", w)
	}
	writeRow(separator)
	for _, row := range rows {
		writeRow(row)
	}
	return b.String()
}

func replaceSection(text, name, content string) (string, error) {
	start := "<!-- " + name + ":start -->"
	end := "<!-- " + name + ":end -->"
	i := strings.Index(text, start)
	j := strings.Index(text, end)
	if i < 0 || j < i {
		return "", fmt.Errorf("missing %s … %s markers", start, end)
	}
	return text[:i+len(start)] + "\n\n" + content + "\n" + text[j:], nil
}

func checkPortingGuide(dir string, areas []area) problems {
	guide, err := os.ReadFile(filepath.Join(dir, portingGuideFile))
	if err != nil {
		return problems{err.Error()}
	}
	var errs problems
	for _, a := range areas {
		for _, e := range a.entries {
			if e.hasP0() && !strings.Contains(string(guide), "["+e.id+"]("+e.link()+")") {
				errs = append(errs, fmt.Sprintf("%s: %s has a P0 part but no link to %s in the interop contract", portingGuideFile, e.id, e.link()))
			}
		}
	}
	return errs
}

func printList(areas []area) {
	for _, a := range areas {
		for _, e := range a.entries {
			fmt.Printf("%s\t%s\tDesktop %s · Android %s · iOS %s\t%s\t%s\n", e.id, e.priorityLabel(), e.desktop, e.android, e.ios, e.link(), e.name)
		}
	}
}
