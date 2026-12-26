window.SkillexBackend = (() => {
  const config = window.SKILLEX_SUPABASE_CONFIG;
  const client = config && window.supabase?.createClient
    ? (window.__SKILLEX_SUPABASE_CLIENT ||= window.supabase.createClient(config.url, config.publishableKey))
    : null;

  function getClient() {
    if (!client) {
      throw new Error("Skillex backend is not configured. Check the Supabase public configuration.");
    }
    return client;
  }

  function throwIfError(result) {
    if (result.error) {
      const { code, message = "" } = result.error;
      const messagingRelationMissing = (code === "42P01" || code === "PGRST205")
        && /swap_messages/i.test(message);
      const messagingColumnsMissing = (code === "42703" || code === "PGRST204")
        && /(accepted_at|requester_acceptance_seen_at)/i.test(message);
      const messagingSafetyRelationsMissing = (code === "42P01" || code === "PGRST205")
        && /swap_(conversation_hides|message_hides|user_blocks|message_reports)/i.test(message);
      const batchFunctionsMissing = (code === "PGRST202" || code === "42883")
        && /(get_message_inbox|replace_saved_skills|replace_saved_lessons|replace_learning_progress|replace_learning_state|apply_learning_changes)/i.test(message);
      if (messagingRelationMissing || messagingColumnsMissing) {
        const migrationError = new Error(
          "In-site messaging is not set up yet. Apply supabase/migrations/20261225202800_in_site_messages.sql to the Skillex Supabase project."
        );
        migrationError.cause = result.error;
        throw migrationError;
      }
      if (messagingSafetyRelationsMissing) {
        const migrationError = new Error(
          "Messaging is temporarily unavailable because safety controls are not fully set up. Please try again later."
        );
        migrationError.cause = result.error;
        throw migrationError;
      }
      if (batchFunctionsMissing) {
        const inboxFunctionMissing = /get_message_inbox/i.test(message);
        const migrationError = new Error(inboxFunctionMissing
          ? "In-site messaging is not set up yet. Apply supabase/migrations/20261226190000_query_indexes_and_batch_operations.sql to the Skillex Supabase project."
          : "Learning sync is not set up yet. Apply supabase/migrations/20261226190000_query_indexes_and_batch_operations.sql to the Skillex Supabase project.");
        migrationError.cause = result.error;
        throw migrationError;
      }
      if ((code === "42703" || code === "PGRST204")
        && /custom_skill/i.test(message)
        && /(profile_skills|swap_requests)/i.test(message)) {
        const migrationError = new Error(
          "The Skillex database is missing custom-skill support. Apply supabase/migrations/20261115120000_support_custom_swap_skills.sql to the Skillex Supabase project."
        );
        migrationError.cause = result.error;
        throw migrationError;
      }
      throw result.error;
    }
    return result.data;
  }

  function normalizeGoalNames(value) {
    return String(value || "")
      .split(/[,;\n]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  function findSkillId(value, catalog) {
    const normalized = value.toLowerCase();
    return catalog.find((skill) => skill.id.toLowerCase() === normalized || skill.title.toLowerCase() === normalized)?.id;
  }

  function normalizeCustomSkill(value) {
    return String(value || "").trim().replace(/\s+/g, " ").toLocaleLowerCase();
  }

  function profileSkillKey(skillId, customSkill) {
    if (skillId) return skillId;
    const normalized = normalizeCustomSkill(customSkill);
    return normalized ? `custom:${normalized}` : "";
  }

  function validateCustomSkillLengths(learnGoals, teachGoals, catalog) {
    const customSkills = [...normalizeGoalNames(learnGoals), ...normalizeGoalNames(teachGoals)]
      .filter((name) => !findSkillId(name, catalog));
    if (customSkills.some((name) => name.trim().replace(/\s+/g, " ").length > 80)) {
      throw new Error("Custom skills must be 80 characters or fewer.");
    }
  }

  async function saveProfileSkills(userId, learnGoals, teachGoals, catalog) {
    const db = getClient();
    validateCustomSkillLengths(learnGoals, teachGoals, catalog);
    for (const [intent, value] of [["learn", learnGoals], ["teach", teachGoals]]) {
      const desiredSkills = new Map();
      normalizeGoalNames(value).forEach((name) => {
        const skillId = findSkillId(name, catalog);
        const customSkill = skillId ? null : name.trim().replace(/\s+/g, " ");
        const key = profileSkillKey(skillId, customSkill);
        if (key) desiredSkills.set(key, { skill_id: skillId || null, custom_skill: customSkill, intent, user_id: userId });
      });
      const current = throwIfError(await db.from("profile_skills")
        .select("id,skill_id,custom_skill")
        .eq("user_id", userId)
        .eq("intent", intent));
      const desiredKeys = new Set(desiredSkills.keys());
      const currentKeys = new Set(current.map((entry) => profileSkillKey(entry.skill_id, entry.custom_skill)));
      const removeIds = current.filter((entry) => !desiredKeys.has(profileSkillKey(entry.skill_id, entry.custom_skill)))
        .map((entry) => entry.id);
      const addRows = [...desiredSkills.entries()]
        .filter(([key]) => !currentKeys.has(key))
        .map(([, entry]) => entry);

      if (removeIds.length) {
        throwIfError(await db.from("profile_skills").delete().eq("user_id", userId).in("id", removeIds));
      }
      if (addRows.length) {
        throwIfError(await db.from("profile_skills").insert(addRows));
      }
    }
  }

  async function signIn(email, password) {
    return throwIfError(await getClient().auth.signInWithPassword({ email, password }));
  }

  async function sendPasswordReset(email, redirectTo) {
    return throwIfError(await getClient().auth.resetPasswordForEmail(email, { redirectTo }));
  }

  async function updatePassword(password) {
    return throwIfError(await getClient().auth.updateUser({ password }));
  }

  async function deleteAccount(password, expectedUserId) {
    const db = getClient();
    const { session: currentSession } = throwIfError(await db.auth.getSession());
    if (!currentSession?.user?.email || currentSession.user.id !== expectedUserId) {
      throw new Error("Your session has expired. Log in again before deleting your account.");
    }

    const { user, session } = throwIfError(await db.auth.signInWithPassword({
      email: currentSession.user.email,
      password
    }));
    if (user.id !== expectedUserId || !session?.access_token) {
      throw new Error("The signed-in account could not be verified. Log in again and retry.");
    }

    const response = await fetch("/.netlify/functions/delete-account", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.access_token}` }
    });
    let result;
    try {
      result = await response.json();
    } catch (error) {
      console.error("Skillex account deletion returned an invalid response:", error);
      throw new Error("The account deletion service returned an invalid response. Contact the Skillex team before retrying.");
    }
    if (!response.ok) throw new Error(result.error || "The account deletion service could not complete this request.");

    throwIfError(await db.auth.signOut({ scope: "local" }));
    window.__SKILLEX_PROFILE_CACHE = null;
    window.__SKILLEX_PROFILE_PENDING = null;
    window.__SKILLEX_USER_DATA_CACHE = null;
    return result;
  }

  async function signOut() {
    const result = throwIfError(await getClient().auth.signOut());
    window.__SKILLEX_PROFILE_CACHE = null;
    window.__SKILLEX_PROFILE_PENDING = null;
    window.__SKILLEX_USER_DATA_CACHE = null;
    return result;
  }

  async function getSession() {
    const result = throwIfError(await getClient().auth.getSession());
    return result.session;
  }

  async function loadProfileFromBackend(user, catalog) {
    const db = getClient();
    const profile = throwIfError(await db.from("profiles")
      .select("id,display_name,bio,avatar_path,created_at")
      .eq("id", user.id)
      .single());
    let profileSkills = throwIfError(await db.from("profile_skills")
      .select("skill_id,custom_skill,intent")
      .eq("user_id", user.id));
    const skillTitles = new Map(catalog.map((skill) => [skill.id, skill.title]));
    const metadata = user.user_metadata || {};

    if (!profileSkills.length && (metadata.learn_goals || metadata.teach_goals)) {
      await saveProfileSkills(user.id, metadata.learn_goals, metadata.teach_goals, catalog);
      profileSkills = throwIfError(await db.from("profile_skills")
        .select("skill_id,custom_skill,intent")
        .eq("user_id", user.id));
    } else {
      const existing = new Set(profileSkills
        .filter((entry) => entry.custom_skill)
        .map((entry) => `${entry.intent}:${normalizeCustomSkill(entry.custom_skill)}`));
      const missingCustomSkills = [
        ...normalizeGoalNames(metadata.learn_goals)
          .filter((name) => !findSkillId(name, catalog))
          .map((custom_skill) => ({ user_id: user.id, skill_id: null, custom_skill, intent: "learn" })),
        ...normalizeGoalNames(metadata.teach_goals)
          .filter((name) => !findSkillId(name, catalog))
          .map((custom_skill) => ({ user_id: user.id, skill_id: null, custom_skill, intent: "teach" }))
      ].filter((entry) => {
        const key = `${entry.intent}:${normalizeCustomSkill(entry.custom_skill)}`;
        if (existing.has(key)) return false;
        existing.add(key);
        return true;
      });
      if (missingCustomSkills.length) {
        throwIfError(await db.from("profile_skills").insert(missingCustomSkills));
        profileSkills.push(...missingCustomSkills);
      }
    }
    const resolvedLearnGoals = profileSkills.filter((entry) => entry.intent === "learn")
      .map((entry) => entry.custom_skill || skillTitles.get(entry.skill_id)).filter(Boolean);
    const resolvedTeachGoals = profileSkills.filter((entry) => entry.intent === "teach")
      .map((entry) => entry.custom_skill || skillTitles.get(entry.skill_id)).filter(Boolean);

    return {
      id: user.id,
      name: profile.display_name || metadata.display_name || user.email?.split("@")[0] || "Learner",
      email: user.email || "",
      bio: profile.bio || metadata.bio || "",
      role: metadata.role || (resolvedTeachGoals.length ? "Both" : "Learner"),
      learnGoals: resolvedLearnGoals.join(", "),
      teachGoals: resolvedTeachGoals.join(", "),
      joinedAt: profile.created_at,
      avatarPath: profile.avatar_path
    };
  }

  async function loadProfile(user, catalog) {
    const cached = window.__SKILLEX_PROFILE_CACHE;
    if (cached?.userId === user.id && cached.expiresAt > Date.now()) return cached.profile;
    if (window.__SKILLEX_PROFILE_PENDING?.userId === user.id) {
      return window.__SKILLEX_PROFILE_PENDING.promise;
    }

    const promise = loadProfileFromBackend(user, catalog)
      .then((profile) => {
        window.__SKILLEX_PROFILE_CACHE = {
          userId: user.id,
          profile,
          expiresAt: Date.now() + 30000
        };
        return profile;
      })
      .finally(() => {
        window.__SKILLEX_PROFILE_PENDING = null;
      });
    window.__SKILLEX_PROFILE_PENDING = { userId: user.id, promise };
    return promise;
  }

  async function updateProfile(user, values, catalog) {
    const db = getClient();
    validateCustomSkillLengths(values.learnGoals, values.teachGoals, catalog);
    const changes = {
      data: {
        display_name: values.name,
        bio: values.bio,
        learn_goals: values.learnGoals,
        teach_goals: values.teachGoals
      }
    };
    const emailChangePending = values.email !== user.email;
    if (emailChangePending) changes.email = values.email;
    const authUser = throwIfError(await db.auth.updateUser(changes));
    throwIfError(await db.from("profiles").update({
      display_name: values.name,
      bio: values.bio
    }).eq("id", user.id));
    await saveProfileSkills(user.id, values.learnGoals, values.teachGoals, catalog);
    window.__SKILLEX_PROFILE_CACHE = null;
    const profile = await loadProfile({
      ...user,
      email: authUser.user.email,
      user_metadata: authUser.user.user_metadata
    }, catalog);
    return { profile, emailChangePending };
  }

  const courseCacheKey = "skillex-course-catalog-v1";
  const courseCacheLifetime = 6 * 60 * 60 * 1000;

  function readCourseCache() {
    try {
      const cached = JSON.parse(window.localStorage.getItem(courseCacheKey) || "null");
      if (!Array.isArray(cached?.courses)
        || !cached.courses.every((course) => course && typeof course.id === "string" && typeof course.title === "string")) {
        return null;
      }
      return cached;
    } catch (error) {
      console.error("Could not read the saved Skillex course catalogue:", error);
      return null;
    }
  }

  function writeCourseCache(courses, expiresAt) {
    try {
      window.localStorage.setItem(courseCacheKey, JSON.stringify({ courses, expiresAt }));
    } catch (error) {
      console.error("Could not save the Skillex course catalogue for offline use:", error);
    }
  }

  async function loadCourses() {
    const now = Date.now();
    const memoryCache = window.__SKILLEX_COURSES_CACHE;
    if (memoryCache?.expiresAt > now) return memoryCache.courses;
    if (window.__SKILLEX_COURSES_PENDING) return window.__SKILLEX_COURSES_PENDING;

    const persistentCache = readCourseCache();
    if (persistentCache?.expiresAt > now || (typeof navigator !== "undefined" && navigator.onLine === false)) {
      window.__SKILLEX_COURSES_CACHE = {
        courses: persistentCache.courses,
        expiresAt: persistentCache.expiresAt
      };
      return persistentCache.courses;
    }

    const promise = Promise.resolve()
      .then(() => getClient().from("skills")
        .select("id,title,category,description,course_content")
        .order("title"))
      .then((result) => {
        const courses = throwIfError(result);
        const expiresAt = Date.now() + courseCacheLifetime;
        window.__SKILLEX_COURSES_CACHE = { courses, expiresAt };
        writeCourseCache(courses, expiresAt);
        return courses;
      })
      .catch((error) => {
        if (!persistentCache) throw error;
        console.warn("Using the saved Skillex course catalogue because refresh failed:", error);
        window.__SKILLEX_COURSES_CACHE = {
          courses: persistentCache.courses,
          expiresAt: persistentCache.expiresAt
        };
        return persistentCache.courses;
      })
      .finally(() => {
        window.__SKILLEX_COURSES_PENDING = null;
      });
    window.__SKILLEX_COURSES_PENDING = promise;
    return promise;
  }

  async function loadProfileSkills(userId) {
    return throwIfError(await getClient().from("profile_skills")
      .select("user_id,skill_id,custom_skill,intent,proficiency,notes")
      .eq("user_id", userId));
  }

  async function loadSwapRequests(userId, catalog) {
    const db = getClient();
    const requestRows = throwIfError(await db.from("swap_requests")
      .select("id,requester_id,receiver_id,learn_skill_id,teach_skill_id,learn_custom_skill,teach_custom_skill,message,status,created_at,updated_at,accepted_at,requester_acceptance_seen_at")
      .or(`requester_id.eq.${userId},receiver_id.eq.${userId}`)
      .order("created_at", { ascending: false }));
    const peerIds = [...new Set(requestRows.map((request) =>
      request.requester_id === userId ? request.receiver_id : request.requester_id
    ))];
    const peers = peerIds.length
      ? throwIfError(await db.from("profiles").select("id,display_name").in("id", peerIds))
      : [];
    const peerNames = new Map(peers.map((peer) => [peer.id, peer.display_name]));
    const skillTitles = new Map(catalog.map((skill) => [skill.id, skill.title]));

    return requestRows.map((request) => {
      const peerId = request.requester_id === userId ? request.receiver_id : request.requester_id;
      return {
        id: request.id,
        requesterId: request.requester_id,
        receiverId: request.receiver_id,
        peerId,
        peerName: peerNames.get(peerId) || "Skillex learner",
        learnSkill: skillTitles.get(request.learn_skill_id) || request.learn_custom_skill || request.learn_skill_id,
        teachSkill: skillTitles.get(request.teach_skill_id) || request.teach_custom_skill || request.teach_skill_id,
        learnSkillId: request.learn_skill_id,
        teachSkillId: request.teach_skill_id,
        ...(request.learn_custom_skill ? { learnCustomSkill: request.learn_custom_skill } : {}),
        ...(request.teach_custom_skill ? { teachCustomSkill: request.teach_custom_skill } : {}),
        message: request.message,
        status: request.status,
        createdAt: request.created_at,
        updatedAt: request.updated_at,
        acceptedAt: request.accepted_at,
        acceptanceSeenAt: request.requester_acceptance_seen_at
      };
    });
  }

  async function loadUserData(userId, catalog) {
    const db = getClient();
    const [saved, progress, savedLessons, requests] = await Promise.all([
      db.from("saved_skills").select("skill_id").eq("user_id", userId),
      db.from("learning_progress").select("skill_id,completed_lessons,active_lesson,notes,quiz_scores,time_spent_seconds,updated_at").eq("user_id", userId),
      db.from("saved_lessons").select("skill_id,lesson_title").eq("user_id", userId),
      db.from("swap_requests")
        .select("id,requester_id,receiver_id,learn_skill_id,teach_skill_id,learn_custom_skill,teach_custom_skill,message,status,created_at,updated_at,accepted_at,requester_acceptance_seen_at")
        .or(`requester_id.eq.${userId},receiver_id.eq.${userId}`)
        .order("created_at", { ascending: false })
    ]);
    const requestRows = throwIfError(requests);
    const peerIds = [...new Set(requestRows.map((request) =>
      request.requester_id === userId ? request.receiver_id : request.requester_id
    ))];
    const peers = peerIds.length
      ? throwIfError(await db.from("profiles").select("id,display_name").in("id", peerIds))
      : [];
    const peerNames = new Map(peers.map((peer) => [peer.id, peer.display_name]));
    const skillTitles = new Map(catalog.map((skill) => [skill.id, skill.title]));

    return {
      saved: throwIfError(saved).map((entry) => entry.skill_id),
      progress: throwIfError(progress).reduce((map, entry) => {
        map[entry.skill_id] = {
          completedLessons: entry.completed_lessons,
          activeLesson: entry.active_lesson || "",
          notes: entry.notes,
          quizScores: entry.quiz_scores,
          timeSpentSeconds: entry.time_spent_seconds,
          lastUpdated: Date.parse(entry.updated_at)
        };
        return map;
      }, {}),
      savedLessons: throwIfError(savedLessons)
        .map((entry) => `${entry.skill_id}::${entry.lesson_title}`),
      requests: requestRows.map((request) => {
        const peerId = request.requester_id === userId ? request.receiver_id : request.requester_id;
        return {
          id: request.id,
          requesterId: request.requester_id,
          receiverId: request.receiver_id,
          peerId,
          peerName: peerNames.get(peerId) || "Skillex learner",
          learnSkill: skillTitles.get(request.learn_skill_id) || request.learn_custom_skill || request.learn_skill_id,
          teachSkill: skillTitles.get(request.teach_skill_id) || request.teach_custom_skill || request.teach_skill_id,
          learnSkillId: request.learn_skill_id,
          teachSkillId: request.teach_skill_id,
          ...(request.learn_custom_skill ? { learnCustomSkill: request.learn_custom_skill } : {}),
          ...(request.teach_custom_skill ? { teachCustomSkill: request.teach_custom_skill } : {}),
          message: request.message,
          status: request.status,
          createdAt: request.created_at,
          updatedAt: request.updated_at,
          acceptedAt: request.accepted_at,
          acceptanceSeenAt: request.requester_acceptance_seen_at
        };
      })
    };
  }

  async function saveProgress(userId, skillId, progress) {
    const db = getClient();
    return throwIfError(await db.from("learning_progress").upsert({
      user_id: userId,
      skill_id: skillId,
      completed_lessons: progress.completedLessons || [],
      active_lesson: progress.activeLesson || null,
      notes: progress.notes || "",
      quiz_scores: progress.quizScores || {},
      time_spent_seconds: progress.timeSpentSeconds || 0
    }, { onConflict: "user_id,skill_id" }));
  }

  function normalizeProgressRows(progressBySkill) {
    return Object.entries(progressBySkill).map(([skillId, progress]) => ({
      skill_id: skillId,
      completed_lessons: progress.completedLessons || [],
      active_lesson: progress.activeLesson || null,
      notes: progress.notes || "",
      quiz_scores: progress.quizScores || {},
      time_spent_seconds: progress.timeSpentSeconds || 0
    }));
  }

  function normalizeSavedLessonRows(lessonKeys) {
    return lessonKeys.map((key) => {
      const separator = key.indexOf("::");
      if (separator < 1 || separator + 2 >= key.length) {
        throw new Error("The saved lesson list contains an invalid entry.");
      }
      return {
        skill_id: key.slice(0, separator),
        lesson_title: key.slice(separator + 2)
      };
    });
  }

  async function replaceLearningProgress(userId, progressBySkill) {
    if (!userId) throw new Error("A signed-in learner is required to save progress.");
    return throwIfError(await getClient().rpc("replace_learning_progress", {
      p_progress: normalizeProgressRows(progressBySkill)
    }));
  }

  async function replaceLearningState(userId, savedSkillIds, lessonKeys, progressBySkill) {
    if (!userId) throw new Error("A signed-in learner is required to sync learning data.");
    return throwIfError(await getClient().rpc("replace_learning_state", {
      p_saved_skill_ids: savedSkillIds,
      p_lesson_keys: normalizeSavedLessonRows(lessonKeys),
      p_progress: normalizeProgressRows(progressBySkill)
    }));
  }

  async function applyLearningChanges(changes) {
    return throwIfError(await getClient().rpc("apply_learning_changes", {
      p_saved_skill_changes: changes.savedSkills || [],
      p_lesson_changes: (changes.savedLessons || []).map((entry) => {
        const separator = entry.key.indexOf("::");
        if (separator < 1 || separator + 2 >= entry.key.length) {
          throw new Error("The offline saved lesson list contains an invalid entry.");
        }
        return {
          skill_id: entry.key.slice(0, separator),
          lesson_title: entry.key.slice(separator + 2),
          saved: entry.saved
        };
      }),
      p_progress: normalizeProgressRows(changes.progress || {})
    }));
  }

  async function replaceSavedSkills(userId, skillIds) {
    if (!userId) throw new Error("A signed-in learner is required to save skills.");
    return throwIfError(await getClient().rpc("replace_saved_skills", {
      p_skill_ids: skillIds
    }));
  }

  async function replaceSavedLessons(userId, lessonKeys) {
    if (!userId) throw new Error("A signed-in learner is required to save lessons.");
    return throwIfError(await getClient().rpc("replace_saved_lessons", {
      p_lesson_keys: normalizeSavedLessonRows(lessonKeys)
    }));
  }

  async function loadMatches(userId) {
    const db = getClient();
    const entries = throwIfError(await db.from("profile_skills")
      .select("user_id,skill_id,custom_skill,intent")
      .neq("user_id", userId));
    const peerIds = [...new Set(entries.map((entry) => entry.user_id))];
    if (!peerIds.length) return [];
    const profiles = throwIfError(await db.from("profiles")
      .select("id,display_name,bio")
      .in("id", peerIds));
    const profileMap = new Map(profiles.map((profile) => [profile.id, profile]));
    return entries.map((entry) => ({
      ...entry,
      name: profileMap.get(entry.user_id)?.display_name || "Skillex learner",
      bio: profileMap.get(entry.user_id)?.bio || ""
    }));
  }

  async function loadCommunityPosts(skillId) {
    let query = getClient().from("community_posts")
      .select("id,user_id,skill_id,body,status,created_at")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(100);
    if (skillId) query = query.eq("skill_id", skillId);
    const posts = throwIfError(await query);
    const userIds = [...new Set(posts.map((post) => post.user_id))];
    const profiles = userIds.length
      ? throwIfError(await getClient().from("profiles").select("id,display_name").in("id", userIds))
      : [];
    const names = new Map(profiles.map((profile) => [profile.id, profile.display_name]));
    return posts.map((post) => ({
      ...post,
      author: names.get(post.user_id) || "Skillex member"
    }));
  }

  async function createCommunityPost(userId, skillId, body) {
    return throwIfError(await getClient().from("community_posts").insert({
      user_id: userId,
      skill_id: skillId,
      body: body.trim(),
      status: "published"
    }).select("id,user_id,skill_id,body,status,created_at").single());
  }

  function rankMatches(entries, learnSkillId, teachSkillId) {
    const selectionKey = (selection) => {
      if (typeof selection === "string") return selection;
      return profileSkillKey(selection?.skillId, selection?.customSkill);
    };
    const learnKey = selectionKey(learnSkillId);
    const teachKey = selectionKey(teachSkillId);
    const peers = new Map();
    for (const entry of entries) {
      if (!peers.has(entry.user_id)) {
        peers.set(entry.user_id, {
          id: entry.user_id,
          name: entry.name,
          bio: entry.bio,
          teaches: [],
          learns: [],
          teachKeys: [],
          learnKeys: [],
          skillLabels: Object.create(null)
        });
      }
      const peer = peers.get(entry.user_id);
      const key = profileSkillKey(entry.skill_id, entry.custom_skill);
      if (!key) continue;
      const intent = entry.intent === "teach" ? "teach" : "learn";
      peer[intent === "teach" ? "teaches" : "learns"].push(entry.custom_skill || entry.skill_id);
      peer[intent === "teach" ? "teachKeys" : "learnKeys"].push(key);
      if (entry.custom_skill) peer.skillLabels[key] = entry.custom_skill;
    }

    const selectedSkills = new Set([learnKey, teachKey].filter(Boolean));
    return [...peers.values()]
      .map((peer) => {
        const matchedSkills = [...selectedSkills].filter((skillId) =>
          peer.teachKeys.includes(skillId) || peer.learnKeys.includes(skillId)
        );
        if (!matchedSkills.length) return null;

        const canTeachWanted = peer.teachKeys.includes(learnKey);
        const wantsOffered = peer.learnKeys.includes(teachKey);
        const score = canTeachWanted && wantsOffered ? 3 : canTeachWanted || wantsOffered ? 2 : 1;
        return {
          ...peer,
          matchedSkills: matchedSkills.map((skillId) => peer.skillLabels[skillId] || skillId),
          score
        };
      })
      .filter(Boolean)
      .sort((left, right) => right.score - left.score
        || String(left.name || "").localeCompare(String(right.name || "")));
  }

  async function createSwapRequest(request) {
    return throwIfError(await getClient().from("swap_requests").insert({
      requester_id: request.requesterId,
      receiver_id: request.receiverId,
      learn_skill_id: request.learnSkillId || null,
      teach_skill_id: request.teachSkillId || null,
      learn_custom_skill: request.learnCustomSkill || null,
      teach_custom_skill: request.teachCustomSkill || null,
      message: request.message || "",
      status: "requested"
    }).select("id").single());
  }

  async function updateSwapStatus(id, status) {
    return throwIfError(await getClient().from("swap_requests")
      .update({ status })
      .eq("id", id)
      .select("id")
      .single());
  }

  async function markSwapAcceptanceSeen(requestIds, requesterId) {
    const ids = [...new Set((Array.isArray(requestIds) ? requestIds : [requestIds])
      .filter((id) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)))];
    if (!ids.length || !requesterId) return [];
    const updated = throwIfError(await getClient().from("swap_requests")
      .update({ requester_acceptance_seen_at: new Date().toISOString() })
      .in("id", ids)
      .eq("requester_id", requesterId)
      .is("requester_acceptance_seen_at", null)
      .select("id"));
    return updated.map((entry) => entry.id);
  }

  async function loadSwapMessages(requestId, limit = 100) {
    const messages = throwIfError(await getClient().from("swap_messages")
      .select("id,swap_request_id,sender_id,body,created_at,read_at")
      .eq("swap_request_id", requestId)
      .order("created_at", { ascending: false })
      .limit(limit));
    const messageIds = messages.map((message) => message.id);
    const hiddenMessages = messageIds.length
      ? throwIfError(await getClient().from("swap_message_hides")
        .select("message_id")
        .in("message_id", messageIds))
      : [];
    const hiddenIds = new Set(hiddenMessages.map((entry) => entry.message_id));
    return messages.filter((message) => !hiddenIds.has(message.id)).reverse();
  }

  async function loadMessageInbox(userId, catalog) {
    if (!userId) return [];
    const skillTitles = new Map(catalog.map((skill) => [skill.id, skill.title]));
    const rows = throwIfError(await getClient().rpc("get_message_inbox"));
    return rows.map((row) => {
      const latestMessage = row.latest_message
        ? {
          ...row.latest_message,
          body: row.latest_message_hidden ? "Message hidden for you." : row.latest_message.body
        }
        : null;
      return {
        id: row.id,
        requesterId: row.requester_id,
        receiverId: row.receiver_id,
        peerId: row.requester_id === userId ? row.receiver_id : row.requester_id,
        peerName: row.peer_name || "Skillex learner",
        learnSkill: skillTitles.get(row.learn_skill_id) || row.learn_custom_skill || row.learn_skill_id,
        teachSkill: skillTitles.get(row.teach_skill_id) || row.teach_custom_skill || row.teach_skill_id,
        learnSkillId: row.learn_skill_id,
        teachSkillId: row.teach_skill_id,
        ...(row.learn_custom_skill ? { learnCustomSkill: row.learn_custom_skill } : {}),
        ...(row.teach_custom_skill ? { teachCustomSkill: row.teach_custom_skill } : {}),
        message: row.message,
        status: row.status,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        acceptedAt: row.accepted_at,
        acceptanceSeenAt: row.requester_acceptance_seen_at,
        latestMessage,
        unreadCount: Number(row.unread_count) || 0,
        blockedByMe: row.blocked_by_me
      };
    });
  }

  async function sendSwapMessage(requestId, senderId, body) {
    const normalizedBody = String(body || "").trim();
    if (!requestId || !senderId) throw new Error("A signed-in participant is required to send a message.");
    if (!normalizedBody) throw new Error("Write a message before sending it.");
    if (normalizedBody.length > 2000) throw new Error("Messages must be 2,000 characters or fewer.");
    return throwIfError(await getClient().from("swap_messages").insert({
      swap_request_id: requestId,
      sender_id: senderId,
      body: normalizedBody
    }).select("id,swap_request_id,sender_id,body,created_at,read_at").single());
  }

  async function markSwapMessagesRead(requestId, readerId) {
    if (!requestId || !readerId) return [];
    return throwIfError(await getClient().from("swap_messages")
      .update({ read_at: new Date().toISOString() })
      .eq("swap_request_id", requestId)
      .neq("sender_id", readerId)
      .is("read_at", null)
      .select("id"));
  }

  async function hideSwapConversation(requestId, userId) {
    if (!requestId || !userId) throw new Error("A signed-in participant is required to hide this conversation.");
    return throwIfError(await getClient().from("swap_conversation_hides")
      .upsert({ swap_request_id: requestId, user_id: userId, hidden_at: new Date().toISOString() })
      .select("swap_request_id")
      .single());
  }

  async function hideSwapMessage(messageId, userId) {
    if (!messageId || !userId) throw new Error("A signed-in participant is required to hide this message.");
    return throwIfError(await getClient().from("swap_message_hides")
      .insert({ message_id: messageId, user_id: userId })
      .select("message_id")
      .single());
  }

  async function unsendSwapMessage(messageId, senderId) {
    if (!messageId || !senderId) throw new Error("A signed-in sender is required to unsend this message.");
    return throwIfError(await getClient().from("swap_messages")
      .delete()
      .eq("id", messageId)
      .eq("sender_id", senderId)
      .select("id")
      .single());
  }

  async function setSwapUserBlock(blockerId, blockedUserId, blocked) {
    if (!blockerId || !blockedUserId || blockerId === blockedUserId) {
      throw new Error("Choose a valid member to block.");
    }
    const query = getClient().from("swap_user_blocks");
    if (blocked) {
      return throwIfError(await query.insert({
        blocker_id: blockerId,
        blocked_user_id: blockedUserId
      }).select("blocked_user_id").single());
    }
    return throwIfError(await query.delete()
      .eq("blocker_id", blockerId)
      .eq("blocked_user_id", blockedUserId)
      .select("blocked_user_id"));
  }

  async function reportSwapUser(report) {
    const reasons = new Set(["harassment", "spam", "scam", "unsafe", "other"]);
    const details = String(report?.details || "").trim();
    if (!report?.reporterId || !report?.reportedUserId || !report?.requestId
      || report.reporterId === report.reportedUserId || !reasons.has(report.reason)
      || details.length > 1000) {
      throw new Error("Choose a valid report reason and keep extra details under 1,000 characters.");
    }
    const db = getClient();
    const { session } = throwIfError(await db.auth.getSession());
    if (!session?.access_token) throw new Error("Sign in before reporting a message.");
    const origin = typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://skillex-hydev.netlify.app";
    const endpoint = new URL("/.netlify/functions/report-message", origin).href;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        reporterId: report.reporterId,
        reportedUserId: report.reportedUserId,
        requestId: report.requestId,
        messageId: report.messageId || null,
        reason: report.reason,
        details
      })
    });
    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error("The report service returned an invalid response.");
    }
    if (response.ok) return result.report || result;
    if (result.code === "REPORT_DELIVERY_UNAVAILABLE") {
      throw new Error("The report could not be sent. Use the Email the report link in the report form.");
    }
    throw new Error(result.error || "We couldn't send your report. Please try again.");
  }

  async function loadUnreadMessageCount(userId) {
    if (!userId) return 0;
    const result = throwIfError(await getClient().from("swap_messages")
      .select("id", { count: "exact", head: true })
      .neq("sender_id", userId)
      .is("read_at", null));
    return result.count || 0;
  }

  function subscribeToSwapMessages(requestIds, onMessage, onStatus) {
    const db = getClient();
    const validRequestIds = [...new Set(requestIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id)))];
    if (!validRequestIds.length || typeof db.channel !== "function") return null;

    let channel = db.channel(`skillex-swap-messages-${crypto.randomUUID()}`);
    validRequestIds.forEach((requestId) => {
      channel = channel.on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "swap_messages",
        filter: `swap_request_id=eq.${requestId}`
      }, (payload) => onMessage(payload.new, "INSERT"));
      channel = channel.on("postgres_changes", {
        event: "DELETE",
        schema: "public",
        table: "swap_messages",
        filter: `swap_request_id=eq.${requestId}`
      }, (payload) => onMessage(payload.old, "DELETE"));
    });
    channel.subscribe((status) => onStatus?.(status));
    return () => {
      if (typeof db.removeChannel === "function") db.removeChannel(channel);
      else channel.unsubscribe?.();
    };
  }

  async function compressAvatar(file) {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file;
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error("This image could not be processed. Choose a different PNG, JPEG, or WebP image.");
    }
    if (bitmap.width <= 512 && bitmap.height <= 512 && file.type === "image/webp" && file.size <= 350 * 1024) {
      bitmap.close?.();
      return file;
    }
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close?.();
      throw new Error("This browser could not prepare the profile photo. Try a different image.");
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const compressed = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
    if (!compressed || compressed.type !== "image/webp" || compressed.size >= file.size) return file;
    return new File([compressed], "profile-photo.webp", { type: "image/webp", lastModified: Date.now() });
  }

  async function uploadAvatar(userId, file, oldPath) {
    const db = getClient();
    const uploadFile = await compressAvatar(file);
    const extension = uploadFile.type === "image/png" ? "png" : uploadFile.type === "image/webp" ? "webp" : "jpg";
    const path = `${userId}/${crypto.randomUUID()}.${extension}`;
    throwIfError(await db.storage.from("avatars").upload(path, uploadFile, {
      contentType: uploadFile.type,
      upsert: false
    }));
    throwIfError(await db.from("profiles").update({ avatar_path: path }).eq("id", userId));
    if (oldPath) throwIfError(await db.storage.from("avatars").remove([oldPath]));
    return path;
  }

  async function getAvatarUrl(path) {
    if (!path) return "";
    const result = throwIfError(await getClient().storage.from("avatars").createSignedUrl(path, 3600));
    return result.signedUrl;
  }

  return {
    isConfigured: Boolean(client),
    signIn,
    sendPasswordReset,
    updatePassword,
    deleteAccount,
    signOut,
    getSession,
    loadProfile,
    updateProfile,
    saveProfileSkills,
    loadCourses,
    loadProfileSkills,
    loadUserData,
    saveProgress,
    replaceLearningProgress,
    replaceLearningState,
    replaceSavedSkills,
    replaceSavedLessons,
    applyLearningChanges,
    loadMatches,
    rankMatches,
    loadCommunityPosts,
    createCommunityPost,
    loadSwapRequests,
    createSwapRequest,
    updateSwapStatus,
    markSwapAcceptanceSeen,
    loadSwapMessages,
    loadMessageInbox,
    sendSwapMessage,
    markSwapMessagesRead,
    hideSwapConversation,
    hideSwapMessage,
    unsendSwapMessage,
    setSwapUserBlock,
    reportSwapUser,
    loadUnreadMessageCount,
    subscribeToSwapMessages,
    uploadAvatar,
    getAvatarUrl
  };
})();
