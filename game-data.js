// Levels, tasks, unlocks, bonus levels and tutorial texts of the web game, straight from the levels repository on GitHub:
// a commit there reaches the published game without a new build.
// Plan: Assets/Scripts/Bootstrap/Docs/LevelEditorSync_Plan.md, section 12.
//
// Unity takes the text with GameData.take() (LiveGameData.jslib) before it builds a scene, so a level in progress never
// changes. Everything fails softly: no network or broken data means the levels built into the game.
(function () {
  // The same repository as LevelGitHubSync.DefaultOwner / DefaultRepo / Branch in Unity.
  var REPO = "BorL-Yan/LetterRow-Levels";
  var BRANCH = "main";
  var START_WAIT = 4000; // ms: the game does not wait longer for GitHub
  var POLL = 120000;     // ms: GitHub answers 60 requests an hour per address without a token
  var BATCH = 10;

  var revision = null; // what is loaded: a commit, or BRANCH when the limit was reached
  var fresh = "";      // JSON that Unity has not taken yet
  var running = null;

  // The commit id makes the file addresses new after every push: by branch name they stay cached for 5 minutes.
  async function head() {
    var r = await fetch("https://api.github.com/repos/" + REPO + "/commits/" + BRANCH,
      { headers: { Accept: "application/vnd.github.sha" }, cache: "no-store" });
    return r.ok ? (await r.text()).trim() : null; // 403 / 429: request limit
  }

  async function file(rev, name) {
    var r = await fetch("https://raw.githubusercontent.com/" + REPO + "/" + rev + "/data/" + name);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(name + ": HTTP " + r.status);
    return r.json();
  }

  // shortcut: one request per level and up to 10 "404" at the end; past ~100 levels publish one file with all of them.
  async function readLevels(rev) {
    var levels = [];
    for (;;) {
      var names = [];
      for (var i = 1; i <= BATCH; i++) names.push("Level_" + String(levels.length + i).padStart(2, "0") + ".json");
      var batch = await Promise.all(names.map(function (n) { return file(rev, n); }));
      var end = batch.indexOf(null);
      levels = levels.concat(end < 0 ? batch : batch.slice(0, end));
      if (end >= 0) return levels;
    }
  }

  async function load() {
    var rev = await head();
    // Limit reached: by branch name only the first time, later it could bring back an older cached version.
    if (rev ? rev === revision : revision) return;
    rev = rev || BRANCH;
    var parts = await Promise.all([readLevels(rev), file(rev, "Progression.json")]);
    var levels = parts[0], progression = parts[1];
    if (!levels.length || !progression || !Array.isArray(progression.unlocks) || !Array.isArray(progression.bonusLevels))
      throw new Error("data/ is incomplete at " + rev);
    levels.forEach(function (level, i) {
      level.level = i + 1; // the file name is the number, as in Unity
      // Settings differ per task type and JsonUtility cannot keep "any object": they travel as text.
      (level.subLevels || []).forEach(function (sub) {
        (sub.tasks || []).forEach(function (task) { task.settings = JSON.stringify(task.settings || {}); });
      });
    });
    fresh = JSON.stringify({ revision: rev, levels: levels, progression: progression });
    revision = rev;
    console.log("[GameData] " + levels.length + " levels from " + REPO + " @ " + rev.slice(0, 7));
  }

  function refresh() {
    if (!running)
      running = load()
        .catch(function (e) { console.warn("[GameData] " + e); })
        .then(function () { running = null; });
    return running;
  }

  function refreshIfVisible() {
    if (!document.hidden) refresh();
  }

  window.GameData = {
    ready: Promise.race([refresh(), new Promise(function (done) { setTimeout(done, START_WAIT); })]),
    take: function () {
      var text = fresh;
      fresh = "";
      return text;
    },
  };
  document.addEventListener("visibilitychange", refreshIfVisible);
  setInterval(refreshIfVisible, POLL);
})();
