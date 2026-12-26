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

test("final video editing track has complete five-stage lesson depth", () => {
  const blueprintSource = appSource.match(/const videoEditingLessonBlueprint = (\[[\s\S]*?\n\];)/)?.[1];
  assert.ok(blueprintSource, "Video Editing lesson blueprint should exist");
  const context = {};
  vm.runInNewContext(`const videoEditingLessonBlueprint = ${blueprintSource}; this.lessons = videoEditingLessonBlueprint;`, context);
  assert.ok(context.lessons.length >= 5 && context.lessons.length <= 8);
  for (const lesson of context.lessons) {
    assert.ok(lesson.examples?.length >= 2);
    assert.ok(lesson.practice?.length > 80);
    assert.ok(lesson.steps?.length >= 4);
    assert.ok(lesson.checks?.length >= 3);
    assert.ok(lesson.finish?.length >= 3);
  }
});

test("batch 5 communication, programming, and design tracks have complete five-stage lesson depth", () => {
  const blueprintSource = appSource.match(/const batchFiveLessonBlueprint = (\{[\s\S]*?\n\};)/)?.[1];
  assert.ok(blueprintSource, "batch 5 lesson blueprint should exist");
  const context = {};
  vm.runInNewContext(`const batchFiveLessonBlueprint = ${blueprintSource}; this.blueprints = batchFiveLessonBlueprint;`, context);
  for (const title of ["Public Speaking", "Python", "UI/UX Design"]) {
    const lessons = context.blueprints[title];
    assert.ok(lessons.length >= 5 && lessons.length <= 8, `${title} should have 5-8 lessons`);
    for (const lesson of lessons) {
      assert.ok(lesson.focus, `${title}/${lesson.title} should explain the lesson focus`);
      assert.ok(lesson.examples?.length >= 2, `${title}/${lesson.title} should include worked examples`);
      assert.ok(lesson.practice?.length > 80, `${title}/${lesson.title} should include a concrete practice task`);
      assert.ok(lesson.steps?.length >= 4, `${title}/${lesson.title} should include practice steps`);
      assert.ok(lesson.checks?.length >= 3, `${title}/${lesson.title} should include 3 check questions`);
      assert.ok(lesson.finish?.length >= 3, `${title}/${lesson.title} should include finish takeaways`);
    }
  }
});

test("batch 4 trending and visual tracks have complete five-stage lesson depth", () => {
  const blueprintSource = appSource.match(/const standardCurriculumBlueprints = (\{[\s\S]*?\n\};)/)?.[1];
  assert.ok(blueprintSource, "standard curriculum blueprints should exist");
  const context = {};
  vm.runInNewContext(`const standardCurriculumBlueprints = ${blueprintSource}; this.blueprints = standardCurriculumBlueprints;`, context);
  for (const title of ["Mobile App Development", "Photography"]) {
    const lessons = context.blueprints[title].lessons;
    assert.ok(lessons.length >= 5 && lessons.length <= 8, `${title} should have 5-8 lessons`);
    for (const lesson of lessons) {
      assert.ok(lesson.focus, `${title}/${lesson.title} should explain the lesson focus`);
      assert.ok(lesson.examples?.length >= 2, `${title}/${lesson.title} should include worked examples`);
      assert.ok(lesson.practice?.length > 80, `${title}/${lesson.title} should include a concrete practice task`);
      assert.ok(lesson.steps?.length >= 4, `${title}/${lesson.title} should include practice steps`);
      assert.ok(lesson.checks?.length >= 3, `${title}/${lesson.title} should include 3 check questions`);
      assert.ok(lesson.finish?.length >= 3, `${title}/${lesson.title} should include finish takeaways`);
    }
  }
  const socialSource = appSource.match(/const socialClippingLessonBlueprint = (\[[\s\S]*?\n\];)/)?.[1];
  assert.ok(socialSource, "Social Media Video Clipping should have a dedicated blueprint");
  const socialContext = {};
  vm.runInNewContext(`const socialClippingLessonBlueprint = ${socialSource}; this.lessons = socialClippingLessonBlueprint;`, socialContext);
  assert.ok(socialContext.lessons.length >= 5 && socialContext.lessons.length <= 8);
  for (const lesson of socialContext.lessons) {
    assert.ok(lesson.practice?.length > 80);
    assert.ok(lesson.steps?.length >= 4);
    assert.ok(lesson.checks?.length >= 3);
    assert.ok(lesson.finish?.length >= 3);
  }
});

test("batch 3 coding tracks have complete five-stage lesson depth", () => {
  const blueprintSource = appSource.match(/const standardCurriculumBlueprints = (\{[\s\S]*?\n\};)/)?.[1];
  assert.ok(blueprintSource, "standard curriculum blueprints should exist");

  const context = {};
  vm.runInNewContext(`const standardCurriculumBlueprints = ${blueprintSource}; this.blueprints = standardCurriculumBlueprints;`, context);
  for (const title of ["HTML & CSS", "JavaScript", "Kotlin"]) {
    const lessons = context.blueprints[title].lessons;
    assert.ok(lessons.length >= 5 && lessons.length <= 8, `${title} should have 5-8 lessons`);
    for (const lesson of lessons) {
      assert.ok(lesson.focus, `${title}/${lesson.title} should explain the lesson focus`);
      assert.ok(lesson.examples?.length >= 2, `${title}/${lesson.title} should include worked examples`);
      assert.ok(lesson.practice?.length > 80, `${title}/${lesson.title} should include a concrete practice task`);
      assert.ok(lesson.steps?.length >= 4, `${title}/${lesson.title} should include practice steps`);
      assert.ok(lesson.checks?.length >= 3, `${title}/${lesson.title} should include 3 check questions`);
      assert.ok(lesson.finish?.length >= 3, `${title}/${lesson.title} should include finish takeaways`);
    }
  }
});

test("batch 2 curriculum tracks have complete five-stage lesson depth", () => {
  const blueprintSource = appSource.match(/const standardCurriculumBlueprints = (\{[\s\S]*?\n\};)/)?.[1];
  assert.ok(blueprintSource, "standard curriculum blueprints should exist");

  const context = {};
  vm.runInNewContext(`const standardCurriculumBlueprints = ${blueprintSource}; this.blueprints = standardCurriculumBlueprints;`, context);
  for (const title of ["Communication Skills", "Entrepreneurship", "Graphic Design"]) {
    const lessons = context.blueprints[title].lessons;
    assert.ok(lessons.length >= 5 && lessons.length <= 8, `${title} should have 5-8 lessons`);
    for (const lesson of lessons) {
      assert.ok(lesson.focus, `${title}/${lesson.title} should explain the lesson focus`);
      assert.ok(lesson.examples?.length >= 2, `${title}/${lesson.title} should include worked examples`);
      assert.ok(lesson.practice?.length > 80, `${title}/${lesson.title} should include a concrete practice task`);
      assert.ok(lesson.steps?.length >= 4, `${title}/${lesson.title} should include practice steps`);
      assert.ok(lesson.checks?.length >= 3, `${title}/${lesson.title} should include 3 check questions`);
      assert.ok(lesson.finish?.length >= 3, `${title}/${lesson.title} should include finish takeaways`);
    }
  }
});

test("every catalog skill has lesson-specific tool-based practice and a concrete mini project", () => {
  const guidesSource = appSource.match(/const skillTeachingGuides = \{[\s\S]*?\n\};/)?.[0];
  const activitiesSource = appSource.match(/const coursePracticeActivities = \{[\s\S]*?\n\};/)?.[0];
  const catalogSource = appSource.match(/const skillCatalog = (\[[\s\S]*?\n\]);/)?.[1];
  const enrichSource = appSource.match(/function enrichLesson\(skill, lesson, index, allLessons\) \{[\s\S]*?\n\}\n\nconst courseLessonPlans/)?.[0]
    ?.replace(/\n\nconst courseLessonPlans$/, "");
  assert.ok(guidesSource, "every course should have a teaching guide");
  assert.ok(activitiesSource, "generated courses should have tailored practical tasks");
  assert.ok(catalogSource, "authored courses should be available for practice checks");
  assert.ok(enrichSource, "course lessons should be enriched with hands-on work");

  const context = {};
  vm.runInNewContext(
    `const skillCatalog = ${catalogSource};\n${guidesSource}\n${activitiesSource}\n${enrichSource}\nthis.skillCatalog = skillCatalog;\nthis.skillTeachingGuides = skillTeachingGuides;\nthis.coursePracticeActivities = coursePracticeActivities;\nthis.enrichLesson = enrichLesson;`,
    context
  );

  const expectedSkills = [
    "HTML & CSS", "JavaScript", "Python", "AI Automation", "AI Prompt Engineering",
    "UI/UX Design", "Graphic Design", "Photography", "Social Media Video Clipping", "Public Speaking",
    "Video Editing", "Business Strategies", "Self Improvement", "Kotlin", "Mobile App Development",
    "Entrepreneurship", "Communication Skills"
  ].sort();
  assert.deepEqual(Object.keys(context.skillTeachingGuides).sort(), expectedSkills);

  const expectedGeneratedCourses = [
    "Social Media Video Clipping", "Public Speaking", "Video Editing", "Business Strategies", "Self Improvement", "Kotlin",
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
    assert.equal(generatedLesson.steps, undefined);
    if (context.coursePracticeActivities[title]) {
      assert.equal(generatedLesson.exercises[0], context.coursePracticeActivities[title][0]);
      assert.doesNotMatch(generatedLesson.interactive, new RegExp(context.coursePracticeActivities[title][0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    }
  }

  const generatedCourseTitles = expectedGeneratedCourses.filter((title) =>
    !context.skillCatalog.some((skill) => skill.title === title)
  );
  const courses = expectedSkills.map((title) => {
    const authored = context.skillCatalog.find((skill) => skill.title === title);
    const lessons = authored?.lessonDetails?.length
      ? authored.lessonDetails
      : Array.from({ length: 6 }, (_, index) => ({
          title: `Practice ${index + 1}`,
          interactive: "Complete the exercise below, save your evidence, and bring one question to a peer swap session.",
          exercises: [`Complete a 20-minute ${title} drill`],
          miniProject: `Create a small ${title} project that solves a real student problem and share it for feedback.`
        }));
    return {
      title,
      lessons: lessons.map((lesson, index) => context.enrichLesson({ title }, lesson, index, lessons))
    };
  });

  assert.deepEqual(generatedCourseTitles, expectedGeneratedCourses);
  for (const course of courses) {
    const exercises = course.lessons.flatMap((lesson) => lesson.exercises || [])
      .map((exercise) => exercise.trim().toLowerCase());
    assert.equal(new Set(exercises).size, exercises.length, `${course.title} should not repeat an exercise across lessons`);
    const quickActivities = course.lessons.map((lesson) => lesson.interactive.trim().toLowerCase());
    assert.equal(new Set(quickActivities).size, quickActivities.length, `${course.title} should give each lesson a different Try it activity`);
    const projects = course.lessons.map((lesson) => lesson.miniProject.trim().toLowerCase());
    assert.equal(new Set(projects).size, projects.length, `${course.title} should give each lesson a distinct project focus`);
    for (const lesson of course.lessons) {
      assert.ok(lesson.interactive, `${course.title} · ${lesson.title} should include a quick activity`);
      assert.ok(lesson.exercises?.length, `${course.title} · ${lesson.title} should include practical exercises`);
      assert.ok(
        !lesson.exercises.some((exercise) => exercise.trim().toLowerCase() === lesson.interactive.trim().toLowerCase()),
        `${course.title} · ${lesson.title} should not repeat its Try it activity in Practice`
      );
    }
  }
});

test("remote authored practice remains authoritative while local practice fills gaps", () => {
  const mergeSource = appSource.match(/function mergeLocalCoursePractice\(content, localSkill\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(mergeSource, "course hydration should retain local practice fallbacks");
  const context = {};
  vm.runInNewContext(`${mergeSource}\nthis.mergeLocalCoursePractice = mergeLocalCoursePractice;`, context);

  const merged = context.mergeLocalCoursePractice(
    { lessonDetails: [{ title: "Practice workflow", interactive: "Authored task", exercises: ["Authored exercise"], miniProject: "Authored project", explanation: "Keep this authored explanation" }] },
    { lessonDetails: [{ title: "Practice workflow", interactive: "Use Figma and test a prototype", exercises: ["Test with a peer"], miniProject: "Build and share the prototype" }] }
  );

  assert.equal(merged.lessonDetails[0].interactive, "Authored task");
  assert.deepEqual(Array.from(merged.lessonDetails[0].exercises), ["Authored exercise"]);
  assert.equal(merged.lessonDetails[0].miniProject, "Authored project");
  assert.equal(merged.lessonDetails[0].explanation, "Keep this authored explanation");

  const filled = context.mergeLocalCoursePractice(
    { lessonDetails: [{ title: "Practice workflow", explanation: "Keep this explanation" }] },
    { lessonDetails: [{ title: "Practice workflow", interactive: "Use Figma and test a prototype", exercises: ["Test with a peer"], miniProject: "Build and share the prototype" }] }
  );
  assert.equal(filled.lessonDetails[0].interactive, "Use Figma and test a prototype");
  assert.deepEqual(Array.from(filled.lessonDetails[0].exercises), ["Test with a peer"]);
  assert.equal(filled.lessonDetails[0].miniProject, "Build and share the prototype");
  assert.equal(filled.lessonDetails[0].explanation, "Keep this explanation");
});

test("browse actions reflect progress and recommendations omit started and saved courses", () => {
  const actionSource = appSource.match(/function getSkillBrowseActionLabel\(progress, progressPercent\) \{[\s\S]*?\n\}/)?.[0];
  const hrefSource = appSource.match(/function getSkillLearningHref\(skill\) \{[\s\S]*?\n\}/)?.[0];
  const recommendationsSource = appSource.match(/function computeRecommendations\(\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(actionSource);
  assert.ok(hrefSource);
  assert.ok(recommendationsSource);
  assert.match(appSource, /const userDataPages = new Set\(\["browse\.html"/);
  assert.match(appSource, /if \(pageAtStart === "browse\.html"\) window\.SkillexRefreshBrowse\?\.\(\);/);

  const actionContext = {};
  vm.runInNewContext(`${actionSource}\nthis.getSkillBrowseActionLabel = getSkillBrowseActionLabel;`, actionContext);
  assert.equal(actionContext.getSkillBrowseActionLabel({ activeLesson: "Lesson 2" }, 20), "Continue learning");
  assert.equal(actionContext.getSkillBrowseActionLabel({ completedLessons: ["Lesson 1"] }, 20), "Continue learning");
  assert.equal(actionContext.getSkillBrowseActionLabel({ activeLesson: "" }, 100), "Review course");
  assert.equal(actionContext.getSkillBrowseActionLabel({}, 0), "Start learning");

  const hrefContext = { getSkillProgress: () => ({ activeLesson: "Lesson 2 / Review" }) };
  vm.runInNewContext(`${hrefSource}\nthis.getSkillLearningHref = getSkillLearningHref;`, hrefContext);
  assert.equal(
    hrefContext.getSkillLearningHref({ id: "html", lessons: ["Lesson 1"] }),
    "skill.html?skill=html&lesson=Lesson%202%20%2F%20Review"
  );

  const catalog = [
    { id: "started", category: "Design" },
    { id: "saved", category: "Design" },
    { id: "fresh", category: "Design" },
    { id: "completed", category: "Design" }
  ];
  const progress = {
    started: { activeLesson: "Lesson 2", completedLessons: [] },
    completed: { completedLessons: ["Lesson 1"] }
  };
  const percentages = { started: 20, saved: 0, fresh: 0, completed: 100 };
  const recommendationsContext = {
    skillCatalog: catalog,
    getSkillProgressMap: () => progress,
    getSkillProgressPercent: (skillId) => percentages[skillId] || 0,
    getSavedSkills: () => ["saved"],
    getSkillById: (skillId) => catalog.find((skill) => skill.id === skillId)
  };
  vm.runInNewContext(`${recommendationsSource}\nthis.computeRecommendations = computeRecommendations;`, recommendationsContext);
  assert.deepEqual(
    Array.from(recommendationsContext.computeRecommendations()).map((skill) => skill.id),
    ["fresh"]
  );
});

test("duplicate username errors give actionable feedback", () => {
  const networkSource = appSource.match(/function isNetworkFailure\(error\) \{[\s\S]*?\n\}/)?.[0];
  const errorSource = appSource.match(/function getUserFacingError\(error, fallback\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(networkSource);
  assert.ok(errorSource);
  const context = { navigator: { onLine: true }, TypeError };
  vm.runInNewContext(`${networkSource}\n${errorSource}\nthis.getUserFacingError = getUserFacingError;`, context);

  assert.equal(
    context.getUserFacingError({
      code: "23505",
      message: "duplicate key value violates unique constraint profiles_username_key",
      details: "Key (username)=(learner) already exists."
    }, "Try again."),
    "That username is already in use. Choose a different username."
  );
  assert.equal(
    context.getUserFacingError({ code: "23505", message: "duplicate key value" }, "Try again."),
    "That value is already in use. Choose a different one."
  );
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
  assert.match(styles, /@media \(max-width: 760px\) \{\s*\.course-unit__header \{\s*grid-template-columns: minmax\(0, 1fr\) auto;/);
  assert.match(styles, /\.btn:not\(\.btn-secondary\):not\(\.btn-tertiary\) \{\s*background: var\(--primary\);\s*color: var\(--primary-ink\);/);
  assert.match(styles, /background-attachment: scroll;/);
  const courseUnitStyles = styles.match(/\.course-unit \{[^}]*\}/g) || [];
  assert.ok(courseUnitStyles.every((rule) => !rule.includes("backdrop-filter: blur")));
});

test("compact navigation keeps core destinations visible and puts other pages in Menu", () => {
  const root = path.join(__dirname, "..");
  const navigation = fs.readFileSync(path.join(root, "js", "navigation.js"), "utf8");
  const styles = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
  const primaryMarkup = navigation.match(/<nav class="quick-nav__links" aria-label="Primary navigation">([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(primaryMarkup);

  assert.match(primaryMarkup, /data-mobile-primary href="index\.html" data-desktop-label="Home"/);
  assert.match(primaryMarkup, /data-mobile-primary href="browse\.html" data-desktop-label="Discover"/);
  assert.doesNotMatch(primaryMarkup, /data-auth="login" href="login\.html"/);
  assert.match(primaryMarkup, /data-mobile-primary data-auth="guest-only" data-compact-menu-only href="index\.html#how-it-works"/);
  assert.match(primaryMarkup, /data-mobile-primary data-auth="guest-only" data-compact-menu-only href="communities\.html"/);
  assert.match(primaryMarkup, /data-mobile-primary href="dashboard\.html" data-auth="dashboard"/);
  assert.match(primaryMarkup, /data-mobile-menu-only data-auth="member-only" href="swap\.html"/);
  assert.match(primaryMarkup, /data-mobile-menu-only data-auth="member-only" href="communities\.html"/);
  assert.match(navigation, /class="quick-nav__more" type="button"/);
  assert.doesNotMatch(navigation, /class="quick-nav__more" data-auth="member-only"/);
  assert.match(navigation, /window\.matchMedia\("\(max-width: 900px\)"\)\.matches/);
  assert.match(navigation, /const getNavigationDestination = \(link\) => \{\s*const href = link\.getAttribute\("href"\);\s*return href \? new URL\(href, window\.location\.href\)\.href : null;\s*\}/);
  assert.match(navigation, /href="login\.html" data-auth="login"/);
  assert.match(navigation, /href="signup\.html" data-auth="request-access"/);

  for (const destination of [
    "messages.html", "saved-skills.html", "profile.html", "settings.html", "contact.html",
    "about.html", "privacy.html", "terms.html", "login.html", "signup.html"
  ]) {
    assert.ok(navigation.includes(`href="${destination}"`), `${destination} should be reachable in navigation`);
  }
  assert.match(navigation, /quick-nav__links:not\(\.quick-nav__menu\) \.quick-nav__link/);
  assert.match(styles, /\.site-header \.quick-nav__links:not\(\.quick-nav__menu\) \.quick-nav__link\[data-mobile-menu-only\]\s*\{\s*display:\s*none !important;/);
  assert.match(styles, /\.site-header \.quick-nav__links:not\(\.quick-nav__menu\) \.quick-nav__link\[data-mobile-primary\]\[data-compact-menu-only\]\s*\{\s*display:\s*none !important;/);
  assert.match(styles, /\.site-header \.quick-nav__links:not\(\.quick-nav__menu\) \.quick-nav__link\[data-mobile-primary\]\[hidden\](?:,|\s*\{)[\s\S]*?display:\s*none !important;/);
  assert.match(styles, /\.site-header\.site-header--guest \.quick-nav__links:not\(\.quick-nav__menu\) \.quick-nav__link\[data-compact-menu-only\][\s\S]*?display:\s*none !important;/);
  assert.match(styles, /\.site-header\.site-header--guest \.quick-nav__more\s*\{\s*display:\s*none !important;/);
  assert.match(styles, /\.site-header\.site-header--guest \.quick-nav__more\s*\{\s*display:\s*inline-flex !important;/);
  assert.match(styles, /\.site-header \.quick-nav__links:not\(\.quick-nav__menu\)::before\s*\{[^}]*background:\s*var\(--nav-active-bg\);/);
  assert.match(styles, /\.site-header\.site-header--guest \.quick-nav__links:not\(\.quick-nav__menu\)::before\s*\{[^}]*height:\s*var\(--active-height\) !important;[^}]*background:\s*var\(--nav-active-bg\) !important;/);
  assert.match(styles, /\.site-header \.quick-nav__more\[hidden\],[\s\S]*?\.site-header \.quick-nav__links \.quick-nav__link\[hidden\]\s*\{\s*display:\s*none !important;/);
  assert.match(styles, /\.site-header \.quick-nav > \.container\s*\{[^}]*justify-content:\s*flex-end;/);
  assert.match(styles, /\.site-header \.quick-nav__more\.has-current-page:not\(\[aria-expanded="true"\]\)/);
  assert.match(styles, /\.site-header \.quick-nav__menu \.quick-nav__link\.active,[\s\S]*?box-shadow:\s*none !important;[\s\S]*?backdrop-filter:\s*none !important;/);
});

test("learner dashboard renders a concise accurate summary and escapes profile content", () => {
  const dashboardFunction = appSource.match(/function renderDashboard\(\) \{[\s\S]*?\n\}(?=\n\nfunction renderSavedSkillsPage)/)?.[0];
  assert.ok(dashboardFunction, "the learner dashboard should have one renderer");

  const elements = new Map([
    "dashboard-profile", "dashboard-primary-action", "dashboard-stats", "saved-skills-list",
    "completed-lessons-list", "progress-overview", "recent-skills-list", "dashboard-recommendations"
  ].map((id) => [id, { innerHTML: "", href: "", textContent: "" }]));
  const skills = new Map([
    ["html-css", { id: "html-css", title: "HTML & CSS", lessons: ["Structure", "Layout"] }],
    ["javascript", { id: "javascript", title: "JavaScript", lessons: ["Variables", "Functions"] }],
    ["python", { id: "python", title: "Python", lessons: ["Values", "Loops"] }]
  ]);
  const progress = {
    "html-css": { completedLessons: ["Structure"], activeLesson: "Layout" },
    javascript: { completedLessons: ["Variables"], activeLesson: "Functions" }
  };
  const progressPercent = { "html-css": 50, javascript: 50, python: 0 };
  const context = {
    STORAGE_KEYS: { timeSpent: "time" },
    document: { getElementById: (id) => elements.get(id) || null },
    getCurrentUser: () => ({
      name: "<img src=x>",
      bio: "<script>unsafe()</script>",
      learnGoals: "Design",
      teachGoals: ""
    }),
    readStorage: () => ({ morning: 3600, evening: 1800 }),
    getLearningStreak: () => 5,
    computeRecommendations: () => [skills.get("python")],
    getSkillProgressMap: () => progress,
    getSkillById: (id) => skills.get(id),
    getSkillProgress: (id) => progress[id] || { completedLessons: [] },
    getSkillProgressPercent: (id) => progressPercent[id] || 0,
    getSavedSkills: () => ["python"],
    getRecentlyViewed: () => ["javascript", "html-css"],
    getSkillLearningHref: (skill) => `skill.html?skill=${skill.id}`,
    getSkillBrowseActionLabel: () => "Continue learning",
    escapeHTML: (value) => String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    })[character])
  };
  vm.runInNewContext(`${dashboardFunction}\nthis.renderDashboard = renderDashboard;`, context);
  context.renderDashboard();

  const metrics = elements.get("dashboard-stats").innerHTML;
  assert.match(metrics, /2<\/strong>\s*<span>Lessons completed/);
  assert.match(metrics, /2<\/strong>\s*<span>Skills in progress/);
  assert.match(metrics, /1h 30m<\/strong>\s*<span>Learning time/);
  assert.match(metrics, /5 days<\/strong>\s*<span>Current streak/);
  assert.doesNotMatch(metrics, /recommendations|exchanges/);
  assert.match(elements.get("dashboard-profile").innerHTML, /Welcome back, &lt;img/);
  assert.match(elements.get("dashboard-profile").innerHTML, /&lt;script&gt;unsafe\(\)&lt;\/script&gt;/);
  assert.equal(elements.get("dashboard-primary-action").href, "skill.html?skill=javascript");
  assert.match(elements.get("progress-overview").innerHTML, /aria-valuenow="33"/);
  assert.match(elements.get("completed-lessons-list").innerHTML, /skill\.html\?skill=javascript/);
});

test("login and invitation cards have a responsive two-column desktop design", () => {
  const root = path.join(__dirname, "..");
  const login = fs.readFileSync(path.join(root, "login.html"), "utf8");
  const styles = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");

  assert.match(login, /class="auth-login-card__intro"[\s\S]*?Welcome back\./);
  assert.match(login, /class="auth-invitation-card__benefits"/);
  assert.match(login, /class="auth-invitation-card__actions"[\s\S]*?Request an invitation/);
  assert.match(login, /href="signup\.html#new-request">Already applied\? Check your request/);
  assert.match(styles, /\.auth-shell--login\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1\.12fr\)\s+minmax\(300px, \.88fr\);/);
  assert.match(styles, /\.auth-shell--login\s*\{[^}]*grid-auto-rows:\s*max-content;[^}]*min-height:\s*0;/);
  assert.match(styles, /main\.auth-shell--login\s*\{\s*min-height:\s*0;/);
  assert.match(styles, /\.auth-invitation-card\s*\{[^}]*align-self:\s*start;[^}]*justify-content:\s*flex-start;/);
  assert.match(styles, /@media \(max-width: 860px\)\s*\{[\s\S]*?\.auth-shell--login\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\);/);
  assert.match(styles, /@media \(max-width: 860px\)\s*\{[\s\S]*?\.auth-invitation-card\s*\{[^}]*justify-content:\s*flex-start;/);
  assert.match(styles, /@media \(min-width: 767\.5px\) and \(max-width: 768\.99px\)[\s\S]*?display:\s*grid !important;[\s\S]*?grid-area:\s*brand;[\s\S]*?display:\s*flex !important;/);
  assert.match(styles, /\.backend-status\s*\{[^}]*position:\s*fixed;[^}]*z-index:\s*3000;/);
});

test("tablet hero, home feature cards, browse panels, and communities keep responsive color and alignment", () => {
  const root = path.join(__dirname, "..");
  const styles = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
  const communityRenderer = appSource.match(/function renderCommunities\(\) \{[\s\S]*?\n\}(?=\n\nfunction attachDiscussionForm)/)?.[0];
  assert.ok(communityRenderer, "communities should keep a dedicated renderer");

  assert.match(styles, /@media \(max-width: 900px\)\s*\{[\s\S]*?grid-template-areas: "brand navigation actions";[\s\S]*?\.quick-nav__links:not\(\.quick-nav__menu\)[\s\S]*?justify-content:\s*flex-end;/);
  assert.match(styles, /@media \(min-width: 901px\)\s*\{[\s\S]*?\.home-page \.hero-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1\.05fr\) minmax\(360px, \.95fr\) !important;/);
  assert.match(styles, /@media \(max-width: 900px\)\s*\{[\s\S]*?\.home-page \.hero-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) !important;[\s\S]*?\.hero-card--exchange\s*\{[^}]*grid-column:\s*1 \/ -1 !important;/);
  assert.match(styles, /\.home-page \.home-skill-grid \.skill-card--featured,\s*\.home-page \.home-skill-grid \.skill-card--featured:hover\s*\{[^}]*grid-column:\s*span 2;[^}]*background:\s*var\(--home-feature\);/);
  assert.match(styles, /\.learning-panel\s*\{\s*align-items:\s*stretch;/);
  assert.match(styles, /@media \(max-width: 620px\)\s*\{[\s\S]*?\.learning-panel\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\);/);
  assert.match(styles, /#community-list \.skill-card\[data-card-tone="lime"\]/);
  assert.match(styles, /#community-list \.skill-card\[data-card-tone="mint"\]/);
  assert.match(styles, /#community-list \.skill-card\[data-card-tone="lilac"\]/);

  const cards = [];
  const container = {
    innerHTML: "",
    addEventListener() {}
  };
  const search = {
    value: "",
    addEventListener() {}
  };
  const context = {
    document: {
      getElementById: (id) => id === "community-list" ? container
        : id === "community-search" ? search
          : null,
      querySelector: () => null
    },
    getCurrentUser: () => null,
    communityData: ["A", "B", "C", "D"].map((skill) => ({ id: skill, skill, focus: `${skill} practice` })),
    getCatalogueCardTone: (index) => ["lime", "mint", "lilac"][index % 3],
    escapeHTML: (value) => String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    })[character]),
    findSkillId: () => ""
  };
  vm.runInNewContext(`${communityRenderer}\nthis.renderCommunities = renderCommunities;`, context);
  context.renderCommunities();
  for (const match of container.innerHTML.matchAll(/data-card-tone="([^"]+)"/g)) cards.push(match[1]);
  assert.deepEqual(cards, ["lime", "mint", "lilac", "lime"]);
});
