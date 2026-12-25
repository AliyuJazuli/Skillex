const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "modules", "learning-ui.js"), "utf8");
const learningDataSource = fs.readFileSync(path.join(__dirname, "..", "js", "modules", "learning-data.js"), "utf8");
const appSource = fs.readFileSync(path.join(__dirname, "..", "js", "script.js"), "utf8");

test("lesson renderer keeps HTML examples and code in text contexts", () => {
  const lessonView = {
    innerHTML: "",
    querySelectorAll(selector) {
      if (selector !== "[data-stage]") return [];
      return Array.from({ length: 5 }, (_, index) => ({
        dataset: { stage: String(index) },
        addEventListener: (type, handler) => {
          if (type === "click") this.stageHandlers[index] = handler;
        }
      }));
    },
    stageHandlers: {},
    querySelector: () => null,
    scrollIntoView: () => {}
  };
  const document = {
    createElement() {
      let text = "";
      return {
        set textContent(value) {
          text = String(value);
        },
        get innerHTML() {
          return text
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;");
        }
      };
    },
    getElementById(id) {
      return id === "lesson-view" ? lessonView : null;
    }
  };
  const window = {};
  vm.runInNewContext(source, { window, document }, { filename: "learning-ui.js" });

  const lesson = {
    title: "HTML examples",
    description: "Markup examples",
    explanation: 'Use <img src="image.jpg" alt="Example">',
    visual: "<h1>Example</h1>",
    code: "</textarea><img src=x>",
    steps: ["Create a <p> paragraph"],
    commonMistakes: ["Forget <alt> text"],
    exercises: ["Add a <section>"],
    quiz: { q: "Which tag is <p>?", options: ["<p>", "<div>"], answer: 0 }
  };
  const renderer = window.SkillSwapLearningUI.createLessonRenderer({
    getSkillLessonEntries: () => [lesson],
    getSkillProgress: () => ({ completedLessons: [], quizScores: {} }),
    saveSkillProgress: () => {},
    isLessonBookmarked: () => false,
    toggleLessonBookmark: () => true,
    addTimeSpent: () => {},
    renderSkillDetailPage: () => {},
    showCourseOverview: () => {},
    escapeHTML(value) {
      const element = document.createElement("div");
      element.textContent = String(value || "");
      return element.innerHTML;
    },
    defaultCodeFor: () => ""
  });

  renderer.renderLessonContent({ id: "html-css" }, lesson.title);
  assert.match(lessonView.innerHTML, /Unit 1 of 1 · Topic 1 of 1/);
  assert.match(lessonView.innerHTML, /Lesson progress/);
  assert.match(lessonView.innerHTML, /class="lesson-stage-content"/);
  assert.match(lessonView.innerHTML, /&lt;img src="image\.jpg"/);
  assert.doesNotMatch(lessonView.innerHTML, /&lt;h1&gt;Example|&lt;\/textarea&gt;&lt;img src=x/);

  lessonView.stageHandlers[1]();

  assert.match(lessonView.innerHTML, /&lt;h1&gt;Example&lt;\/h1&gt;/);
  assert.match(lessonView.innerHTML, /&lt;\/textarea&gt;&lt;img src=x/);
  assert.doesNotMatch(lessonView.innerHTML, /<img src="image\.jpg"/);
  assert.match(lessonView.innerHTML, /aria-label="Explore lesson step"/);
});

test("lesson renderer omits empty content sections instead of showing blank headings", () => {
  const lessonView = {
    innerHTML: "",
    querySelectorAll: () => [],
    querySelector: () => null
  };
  const document = {
    getElementById: (id) => id === "lesson-view" ? lessonView : null
  };
  const window = {};
  vm.runInNewContext(source, { window, document }, { filename: "learning-ui.js" });
  const renderer = window.SkillSwapLearningUI.createLessonRenderer({
    getSkillLessonEntries: () => [{ title: "Foundations", description: "Start with one useful idea." }],
    getSkillProgress: () => ({ completedLessons: [] }),
    saveSkillProgress: () => {},
    isLessonBookmarked: () => false,
    toggleLessonBookmark: () => false,
    addTimeSpent: () => {},
    renderSkillDetailPage: () => {},
    showCourseOverview: () => {},
    escapeHTML: (value) => String(value || ""),
    defaultCodeFor: () => ""
  });

  renderer.renderLessonContent({ id: "design" }, "Foundations");

  assert.match(lessonView.innerHTML, /Start with one useful idea/);
  assert.equal([...lessonView.innerHTML.matchAll(/class="lesson-stage /g)].length, 5);
  assert.match(lessonView.innerHTML, /Step 1 of 5/);
  assert.match(lessonView.innerHTML, /aria-valuenow="20"/);
  assert.doesNotMatch(lessonView.innerHTML, /Why it matters|Visual example|Common mistakes|Mini project/);
});

test("course units preserve every authored lesson while grouping it into five units", () => {
  const window = {};
  vm.runInNewContext(learningDataSource, { window }, { filename: "learning-data.js" });
  const engine = window.SkillSwapLearningData.createSkillCatalogEngine([]);
  const lessons = Array.from({ length: 14 }, (_, index) => ({ title: `Topic ${index + 1}` }));
  const units = engine.groupLessonsIntoUnits(lessons);

  assert.equal(units.length, 5);
  const groupedTitles = [];
  Array.from(units).forEach((unit) => {
    Array.from(unit.lessons).forEach((lesson) => groupedTitles.push(lesson.title));
  });
  assert.deepEqual(groupedTitles, lessons.map((lesson) => lesson.title));
  assert.ok(units.every((unit) => unit.lessons.length > 0));
});

test("every catalog skill has tool-based practice and a concrete mini project", () => {
  const guidesSource = appSource.match(/const skillTeachingGuides = \{[\s\S]*?\n\};/)?.[0];
  const activitiesSource = appSource.match(/const coursePracticeActivities = \{[\s\S]*?\n\};/)?.[0];
  const enrichSource = appSource.match(/function enrichLesson\(skill, lesson, index, allLessons\) \{[\s\S]*?\n\}\n\nconst courseLessonPlans/)?.[0]
    ?.replace(/\n\nconst courseLessonPlans$/, "");
  assert.ok(guidesSource, "every course should have a teaching guide");
  assert.ok(activitiesSource, "generated courses should have tailored practical tasks");
  assert.ok(enrichSource, "course lessons should be enriched with hands-on work");

  const context = {};
  vm.runInNewContext(
    `${guidesSource}\n${activitiesSource}\n${enrichSource}\nthis.skillTeachingGuides = skillTeachingGuides;\nthis.coursePracticeActivities = coursePracticeActivities;\nthis.enrichLesson = enrichLesson;`,
    context
  );

  const expectedSkills = [
    "HTML & CSS", "JavaScript", "Python", "AI Automation", "AI Prompt Engineering",
    "UI/UX Design", "Graphic Design", "Photography", "Mathematics", "Public Speaking",
    "Video Editing", "HTML", "CSS", "Kotlin", "Mobile App Development",
    "Entrepreneurship", "Communication Skills"
  ].sort();
  assert.deepEqual(Object.keys(context.skillTeachingGuides).sort(), expectedSkills);

  const expectedGeneratedCourses = [
    "Mathematics", "Public Speaking", "Video Editing", "HTML", "CSS", "Kotlin",
    "Mobile App Development", "Entrepreneurship", "Communication Skills"
  ].sort();
  assert.deepEqual(Object.keys(context.coursePracticeActivities).sort(), expectedGeneratedCourses);
  for (const activities of Object.values(context.coursePracticeActivities)) {
    assert.equal(activities.length, 6);
    assert.ok(activities.every((activity) => activity.length > 40));
  }

  for (const title of expectedSkills) {
    const guide = context.skillTeachingGuides[title];
    assert.ok(guide.tools, `${title} should name accessible tools`);
    assert.ok(guide.output, `${title} should specify evidence to save`);
    const generatedLesson = context.enrichLesson(
      { id: title.toLowerCase().replaceAll(" ", "-"), title },
      {
        title: "Practice workflow",
        interactive: "Try the current task.",
        exercises: [`Complete a 20-minute ${title} drill`],
        miniProject: `Create a small ${title} project that solves a real student problem and share it for feedback.`
      },
      0,
      []
    );

    assert.match(generatedLesson.interactive, new RegExp(guide.tools.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(generatedLesson.miniProject, new RegExp(guide.project.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(generatedLesson.miniProject, new RegExp(guide.output.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.doesNotMatch(generatedLesson.miniProject, /solves a real student problem/);
    if (context.coursePracticeActivities[title]) {
      assert.match(generatedLesson.interactive, new RegExp(context.coursePracticeActivities[title][0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      assert.notEqual(generatedLesson.exercises[0], `Complete a 20-minute ${title} drill`);
    }
  }
});

test("remote course content keeps the locally enriched practical instructions", () => {
  const mergeSource = appSource.match(/function mergeLocalCoursePractice\(content, localSkill\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(mergeSource, "course hydration should preserve local practice content");
  const context = {};
  vm.runInNewContext(`${mergeSource}\nthis.mergeLocalCoursePractice = mergeLocalCoursePractice;`, context);

  const merged = context.mergeLocalCoursePractice(
    { lessonDetails: [{ title: "Practice workflow", interactive: "Older task", exercises: ["Old exercise"], miniProject: "Old project", explanation: "Keep this authored explanation" }] },
    { lessonDetails: [{ title: "Practice workflow", interactive: "Use Figma and test a prototype", exercises: ["Test with a peer"], miniProject: "Build and share the prototype" }] }
  );

  assert.equal(merged.lessonDetails[0].interactive, "Use Figma and test a prototype");
  assert.deepEqual(Array.from(merged.lessonDetails[0].exercises), ["Test with a peer"]);
  assert.equal(merged.lessonDetails[0].miniProject, "Build and share the prototype");
  assert.equal(merged.lessonDetails[0].explanation, "Keep this authored explanation");
});

test("mobile lesson layout hides the browser scrollbar without disabling scrolling", () => {
  const root = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "skill.html"), "utf8");
  const styles = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
  const overviewStart = html.indexOf('id="course-overview"');
  const lessonViewStart = html.indexOf('id="lesson-view"');

  assert.ok(overviewStart >= 0);
  assert.ok(lessonViewStart > overviewStart);
  assert.match(html.slice(overviewStart, lessonViewStart), /id="lesson-list"/);
  assert.match(html.slice(lessonViewStart), /class="lesson-view"[^>]*hidden/);
  assert.match(styles, /@media \(max-width: 760px\) \{[\s\S]*?html \{[\s\S]*?scrollbar-width: none/);
  assert.match(styles, /html::-webkit-scrollbar,\s*body::-webkit-scrollbar\s*\{\s*display: none;/);
});

test("skill detail switches to one column before curriculum level labels overflow", () => {
  const styles = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");

  assert.match(styles, /@media \(max-width: 1100px\) \{\s*\.skill-detail-grid \{\s*grid-template-columns: minmax\(0, 1fr\);/);
});
