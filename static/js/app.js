/**
 * JustChess app entry (U3). Loaded by templates/index.html as a module.
 *
 * Routing: "/" is the lobby and "/r/{CODE}" a room, switched with
 * history.pushState and popstate, with no page reload (BR1.1, BR1.2).
 * "/learn" and "/learn/{id}" are the opening trainer on its own page (U6,
 * BR5.1), reached from the lobby's "Train" button. The trainer is
 * also mounted into the game's lessons drawer through hooks.lessonsMount,
 * which the game screen calls when the drawer first opens.
 *
 * The room flow's network steps and failure paths live in room-flow.js
 * (enterRoom, actionAnswer, submitMove), tested with fakes; this file
 * dispatches what they return.
 *
 * Opening a room (W3, BR1.4, BR1.5):
 *   1. A "#continue=<token>" fragment is removed from the address bar at once
 *      (replaceState) and redeemed; the new seat is stored.
 *   2. Join with the stored seat token (or none). A different token or slot in
 *      the answer means the stored seat was stale: the new seat replaces it and
 *      the screen says so. 409 room full: the stored seat is removed and the
 *      attached snapshot is drawn as the watcher view. 404: back to the lobby
 *      with "No room with code ...".
 *   3. Read the state with the X-Seat-Token header and draw it.
 *   4. Open the live socket (live.js); every newer snapshot redraws the screen.
 *
 * The screen state lives in screen-state.js (a pure reducer) and every pixel
 * of the game screen is drawn from view-model.js. This file only wires them to
 * the network, the DOM screens and the browser.
 *
 * Moves (W5, BR3.3): the board's move goes through hooks.beforeMove (U4), then
 * POST /moves with the snapshot's version. 200 or 409 apply the returned
 * snapshot; 400/403 slide the piece back and show the server's message for
 * 4 s; a 403 "This isn't your seat" also forgets the seat and switches to
 * watching. Whatever happens, a board still waiting after the answer is
 * rejected, so it can never stay locked.
 *
 * Blunder warnings (U4): at start-up the beforeMove hook is set to
 * createBlunderHook (blunder.js) with the blunder dialog
 * (screens/blunder-tip.js). A refused check is applied with
 * room-flow's applyRefusal: the board slides back, a 409 snapshot goes through
 * handleAnswer like a 409 move answer, and a message goes to the flash line.
 * Every newer snapshot is offered to the dialog (it closes when the position
 * changed), and leaving the room closes it.
 *
 * Notifications (U5): at start-up, before any game screen is built,
 * hooks.notifications is set to the notifications module's toggle (U2's panel
 * runs it inside the switch's click) and hooks.onSnapshot is wrapped so every
 * new snapshot reaches notify.onSnapshot (banner, local notification). The
 * current seat is passed with notify.setSeat when a room is entered (a new
 * seat re-subscribes when the setting is on) and cleared when it is left or the
 * seat is lost; the game screen's banner slot is attached when it is built.
 *
 * Sharing (P2 U1): the top bar's Share button (and the overlay's share-link
 * button) open the share dialog (share-dialog.js): copy, app links, the share
 * sheet and a QR code of the invite link. Its text follows the room state and
 * refreshes while it is open. A copied result line without a clipboard is shown
 * in the overlay to copy by hand.
 *
 * Your games (P2 U2, W5): the lobby gets the seat store and the API for its
 * "Your games" panel, plus one memory object that outlives lobby rebuilds (the
 * 30 s request cap and the last rows). A row opens its room in the page, like
 * joining by code. The "Learn an opening" button is now "Train".
 *
 * Trainer hub (P2 U5, W4, BR3.1-BR3.4): "/learn" is now the hub (hub.js) with
 * its tabs; "/learn/tactics" opens it on the Tactics tab. "/learn/{id}" is the
 * lesson trainer (its "Other lessons" goes back to the hub) and
 * "/learn/tactics/{theme}" the puzzle screen (puzzle.js). One per-device
 * progress store (trainer-progress.js) is shared by the hub, the trainers and
 * the puzzles. The game's lessons drawer lists openings only (listKind).
 *
 * Endgame trainer (P2 U6, W1-W3, BR4.1, BR4.2): the hub gets the Endgames tab
 * (endgame-state.js ENDGAMES_TAB, registered once in the shared registry), whose
 * Play opens "/learn/endgames/{id}", the endgame screen (endgame.js).
 * "/learn/endgames" opens the hub on the Endgames tab.
 *
 * Pass-along and join requests (P2 U3, W1-W4, BR4.1): the game screen's
 * "Play here while waiting" / "Wait for a friend instead" post /mode, and the
 * request banner's Accept / Decline post /join-request/answer, all as seat
 * actions. A join answered 202 (room-flow "request") shows the joiner's waiting
 * text on the game screen and polls /join-request/status every 3 s while the
 * page is visible (pass-along.js createJoinerPoller); the request token waits in
 * session storage. Accepted: the token is stored as seat B and the room is
 * opened again, now seated. Declined, lapsed, busy, declined_recently and too
 * many requests show their text with "Back to your games".
 *
 * The computer takes over from a player who left (issue #2): "Play the computer
 * instead" posts /replace-opponent with the dialog's level (remembered like the
 * stand-in's). The answer is the caller's snapshot as seat A; whenever a
 * snapshot shows this device's token in another slot, the stored seat and the
 * notification seat follow it (followSeatSlot), so nothing needs a reload.
 *
 * Play the computer (P2 U4, W1-W7, BR5.4, BR8.2-BR8.3; 2026-11-15): a player
 * starts a game and presses "Play the computer" on the waiting screen; the
 * difficulty dialog's level is remembered (computer.js writeChoice) and posted
 * with /mode. "Play as White/Black" posts /side while the snapshot's
 * canSwitchSides allows it. In a lobby-made computer room (older rooms) the top bar's
 * Share is hidden; Take back, Hint and Resign post their seat actions with the
 * snapshot's version; a hint is drawn as an arrow (and named on the flash line)
 * until the version changes. When the page shows the computer to move with
 * nothing asked (computer.js shouldResume), it calls computer-move: at once,
 * then at most 3 more times 5 s apart (nextRetry), then shows "The computer
 * didn't answer." with Try again. The socket's computer events update the
 * thinking / queued status, and a takeback event clears the arrow. The blunder
 * check runs unchanged before the player's moves.
 *
 * Gameplay settings: at start-up gameplay.js reads gameplay.yaml's page
 * settings from the shell (capture time, Your-games refresh, computer retries,
 * join poll), keeping the built-in values for anything missing.
 *
 * Seat tokens never appear in a URL or a log line.
 */

import { NETWORK_MESSAGE, createApi, normalizeCode, INVALID_CODE_MESSAGE } from "./api.js";
import { callSafely, hooks, runBeforeMove, setHook } from "./hooks.js";
import { createActivity } from "./activity.js";
import { createLive, socketUrl } from "./live.js";
import { createBlunderHook, dangerOf } from "./blunder.js";
import { createNotifications } from "./notifications.js";
import { actionAnswer, applyRefusal, enterRoom, settleRequest, submitMove } from "./room-flow.js";
import { nextRetry, readChoice, shouldResume, writeChoice } from "./computer.js";
import { clientGameplay, loadFromDocument } from "./gameplay.js";
import { JOINER_TEXT, createJoinerPoller, refusalKind, waitingText } from "./pass-along.js";
import { initialState, reduce } from "./screen-state.js";
import { createRequestStore, createSeatStore, parseContinueFragment, safeStorage } from "./seat-store.js";
import { check as checkHere, covers } from "./local/local-game.js";
import { createLocalPlay, isLocalCode } from "./local/local-play.js";
import { sansOf } from "./local/rules.js";
import { keepOffline } from "./offline.js";
import { createLessonsApi } from "./training/lessons-api.js";
import { mountTrainer } from "./training/trainer.js";
import { mountHub } from "./training/hub.js";
import { mountPuzzle } from "./training/puzzle.js";
import { mountEndgame } from "./training/endgame.js";
import { ENDGAMES_TAB, createEndgamesApi } from "./training/endgame-state.js";
import { SAVED_TAB } from "./training/saved.js";
import { registerTab, sharedRegistry } from "./training/hub-tabs.js";
import { createTrainerProgress } from "./training/trainer-progress.js";
import { applyToDocument, createSettings } from "./settings.js";
import { chooseShareMethod, continueUrl, copyText, inviteUrl, shareLink } from "./share.js";
import { createPlayerIdentity, mountPlayerFooter, recoveryFragment } from "./player-identity.js";
import { createShareDialog } from "./share-dialog.js";
import { announcement, viewModel, winnerOf } from "./view-model.js";
import { createBlunderTip } from "./screens/blunder-tip.js";
import { createGameScreen } from "./screens/game.js";
import { renderLobby } from "./screens/lobby.js";
import { playWinSequence } from "./screens/win-sequence.js";

export const CREATE_FAILED = "Could not create a room. Try again.";
export const SEAT_REFUSED = "This isn't your seat"; // same text as room-flow.js and U1
export const NEEDS_INTERNET = "This needs an internet connection. The game itself goes on without it.";
const SHARED_KEY = "justchess.shared.v1"; // rooms whose link was shared from this tab
const LOCAL_HASH = "#pass-along=";
const LOBBY_TITLE = "JustChess — Play a friend. Play the computer. Get better.";
const LEARN_TITLE = "Learn an opening — JustChess";
const HUB_TITLE = "Train — JustChess";
const TACTICS_TITLE = "Tactics — JustChess";
const ENDGAMES_TITLE = "Endgames — JustChess";
const LEARN_PATH = /^\/learn(?:\/([^/]*))?\/?$/;
const WATCH_DELAY_MS = 3000; // saved positions: one computer move every 3 s while watching (FR7.1; the computer-move limit is 30/min)
const TACTICS_PATH = /^\/learn\/tactics\/([^/]+)\/?$/;
const ENDGAME_PATH = /^\/learn\/endgames\/([^/]+)\/?$/;

export function startApp({
  doc = document,
  win = window,
  fetchImpl = (...args) => win.fetch(...args),
  WebSocketImpl = win.WebSocket,
} = {}) {
  const appRoot = doc.getElementById("app");
  const roomBar = doc.getElementById("room-bar");
  const roomCode = doc.getElementById("room-code");
  const shareButton = doc.getElementById("share");
  const shareDialogElement = doc.getElementById("share-dialog");
  const announcer = doc.getElementById("announcer");
  const homeLink = doc.getElementById("home-link");
  const topbar = doc.querySelector(".topbar");
  if (!appRoot || !roomBar || !shareButton || !announcer || !shareDialogElement) throw new Error("JustChess: the page shell is incomplete");

  loadFromDocument(doc); // gameplay.yaml's page settings, before anything that reads them is built
  doc.documentElement.style.setProperty("--selected-piece-scale", clientGameplay().selectedPiecePercent / 100);
  const settings = createSettings();
  applyToDocument(settings, doc.documentElement);
  const seats = createSeatStore();
  const requests = createRequestStore(); // P2 U3: pending join-request tokens, this tab only
  let playerFooter;
  const player = createPlayerIdentity({ fetchImpl, seats, onChange: () => playerFooter?.render() });
  playerFooter = mountPlayerFooter(doc, win, player);
  const api = createApi(fetchImpl, { player });
  const lessonsApi = createLessonsApi(fetchImpl);
  const progress = createTrainerProgress(); // P2 U5: per-device trainer progress
  const endgamesApi = createEndgamesApi(fetchImpl); // P2 U6
  if (!sharedRegistry.has(ENDGAMES_TAB.id)) registerTab(ENDGAMES_TAB);
  if (!sharedRegistry.has(SAVED_TAB.id)) registerTab(SAVED_TAB); // 2026-11-26 saved positions
  const origin = win.location.origin;
  // P2 U1: Share opens the share dialog (BR3.1-BR3.6); it replaced the inline link field.
  const shareDialog = createShareDialog(shareDialogElement, { trigger: shareButton, navigator: win.navigator });

  // U5: notifications. Registered before any game screen is built (it reads hooks.notifications).
  const notify = createNotifications({ win, doc, settings, fetchImpl });
  setHook("notifications", notify.toggle);
  const previousOnSnapshot = hooks.onSnapshot;
  setHook("onSnapshot", (snapshot, view) => {
    notify.onSnapshot(snapshot, view);
    previousOnSnapshot(snapshot, view);
  });
  notify.init();

  // U6: the lessons drawer holds a trainer with its own board (BR5.1).
  setHook("lessonsMount", (element) => mountTrainer(element, {
    api: lessonsApi, variant: "drawer", settings, win, progress, listKind: "opening",
  }));

  // U4: blunder warnings. The hook checks each move with POST /check-move
  // (the seat token is bound here) and asks through the tip beside the board,
  // with the danger drawn on the board while the tip is open.
  const blunderTip = createBlunderTip({ doc });
  setHook("beforeMove", createBlunderHook({
    // Pass-along is checked on this device, so it needs no connection and no waiting.
    api: { checkMove: async (code, uci, version, options) => (covers(state.snapshot)
      ? { ok: true, status: 200, data: checkHere(state.snapshot, uci) }
      : api.checkMove(code, roomToken, uci, version, options)) },
    settings,
    openDialog: (text, { uci, snapshot, warning }) => {
      const game = screen && screen.kind === "game" ? screen.ui : null;
      const answer = blunderTip.open(text, {
        version: snapshot.version,
        game: snapshot.game,
        returnFocus: () => focusSquare(uci.slice(0, 2)),
      });
      // Across one device, a tip about the far player's move faces that player.
      game?.showDanger(dangerOf(warning), { far: snapshot.mode === "pass_along" && snapshot.turn !== snapshot.colour });
      return answer.finally(() => game?.showDanger(null));
    },
  }));

  let playerReady = Promise.resolve(); // the player check started at the end of startApp
  let state = initialState();
  let screen = null; // { kind: "lobby" | "game", ui }
  let live = null;
  let liveRoom = null; // { code, token }: what the socket is for, also while a pass-along room needs none
  const activity = createActivity({ win });
  const remindersClosed = new Set(); // rooms where the player closed the notifications reminder
  let reloaded = win.performance?.getEntriesByType?.("navigation")[0]?.type === "reload";
  let roomToken = null;
  let roomGeneration = 0;
  let endRun = null;
  let endPhase = null; // null | "sequence" | "shown"
  let wasYourMove = false;
  let joiner = null; // P2 U3: { text, waiting, poller } while this device asks to join
  let takeover = null; // 2026-11-23: { phase, poller? } while this watching device asks to play
  let handingOver = false; // this device is giving its own seat to a watcher ("I'll watch")
  const yourGamesMemory = {}; // P2 U2: the lobby panel's request cap and last rows, kept across lobby rebuilds
  // P2 U4: this page's computer-room state (reset when the room is left).
  let computerUi = freshComputerUi();
  // 2026-11-26 saved positions: the watch panel's pace, pause and the computer's best line (FR7.1, FR7.2).
  let watchUi = freshWatchUi();
  const choiceStorage = safeStorage();
  // 2026-12-26: pass-along is played on this device and sent to the server when it can be reached.
  const localPlay = createLocalPlay({
    api,
    seats,
    storage: safeStorage(),
    timers: { setTimeout: (...args) => win.setTimeout(...args), clearTimeout: (id) => win.clearTimeout(id) },
    onSnapshot: (code, snapshot) => { if (code === state.code) dispatch({ type: "snapshot", snapshot }); },
    onRefused: (code, answer) => { if (code === state.code) handleAnswer(answer); },
    onConflict: (code) => { if (code === state.code) dispatch({ type: "notice", notice: { key: "playedElsewhere" } }); },
    onRoom: localGameGotRoom,
    onChange: (code) => { if (code === state.code) redrawGame(); else refreshLobbyGames(); },
  });

  function freshWatchUi() {
    return { paused: false, timer: null, calling: false, line: null, lineKey: null, lineCalling: false };
  }

  function freshComputerUi() {
    return { hintPending: false, hint: null, noAnswer: false, attempts: 0, lastAttemptAt: null, timer: null, calling: false, position: null };
  }

  // --- screens ----------------------------------------------------------------

  function navigate(path) {
    if (win.location.pathname !== path) win.history.pushState(null, "", path);
  }

  function buildLearn(lessonId) {
    return mountTrainer(appRoot, {
      api: lessonsApi,
      variant: "page",
      settings,
      win,
      progress,
      initialLessonId: lessonId,
      onRoute: (id) => {
        if (id) return navigate(`/learn/${id}`);
        navigate("/learn");
        showHub(); // "Other lessons" goes back to the hub (P2 U5)
      },
    });
  }

  function buildHub(tab) {
    return mountHub(appRoot, {
      api: lessonsApi,
      progress,
      initialTab: tab,
      onOpenLesson: (id) => {
        navigate(`/learn/${id}`);
        showLesson(id);
      },
      onOpenTheme: (theme) => {
        navigate(`/learn/tactics/${theme}`);
        showPuzzle(theme);
      },
      context: {
        endgamesApi,
        onOpenEndgame: openEndgame,
        positionsApi: api, // saved positions (FR3, FR5-FR7)
        doc,
        getLevel: () => readChoice(choiceStorage).level || "casual",
        onStarted: startedFromPosition,
        onMessage: (text) => announce(text),
      },
    });
  }

  /** A game started from a saved position: keep its seat and open it like any new room. */
  async function startedFromPosition(created, kind, level) {
    if (level) writeChoice(choiceStorage, { ...readChoice(choiceStorage), level });
    storeSeat(created.code, { token: created.token, slot: created.slot });
    win.history.pushState(null, "", `/r/${created.code}`);
    await openRoom(created.code, created);
  }

  function openEndgame(id) {
    navigate(`/learn/endgames/${id}`);
    showEndgame(id);
  }

  function buildEndgame(id) {
    return mountEndgame(appRoot, {
      api: endgamesApi,
      positionId: id,
      progress,
      settings,
      win,
      onBack: () => {
        navigate("/learn/endgames");
        showHub("endgames");
      },
      onOpen: openEndgame,
    });
  }

  function buildPuzzle(theme) {
    return mountPuzzle(appRoot, {
      api: lessonsApi,
      theme,
      progress,
      settings,
      win,
      onBack: () => {
        navigate("/learn/tactics");
        showHub("tactics");
      },
    });
  }

  function showScreen(kind, arg = null, { force = false } = {}) {
    if (screen && screen.kind === kind && !force) return screen.ui;
    if (screen) screen.ui.destroy();
    appRoot.replaceChildren();
    let ui;
    if (kind === "learn") ui = buildLearn(arg);
    else if (kind === "hub") ui = buildHub(arg);
    else if (kind === "puzzle") ui = buildPuzzle(arg);
    else if (kind === "endgame") ui = buildEndgame(arg);
    else if (kind === "lobby") {
      ui = renderLobby(appRoot, {
        onStart: startGame,
        onJoin: joinByCode,
        onLearn: openLearn,
        onOpenGame: joinByCode,
        onPlayOffline: openOfflineGame,
        games: { api, seats, win, doc, memory: yourGamesMemory, activity },
        labels: settings.get("labels"),
      });
    } else ui = createGameScreen(appRoot, {
        settings,
        notificationsHook: hooks.notifications,
        onMove,
        onClaimDraw: () => playHere("claimDraw") || seatAction((code, token) => api.claimDraw(code, token)),
        onClaimWin: () => seatAction((code, token) => api.claimWin(code, token)),
        onPlayAgain: () => playHere("playAgain") || seatAction((code, token) => api.rematch(code, token)),
        onEnterPassAlong: () => seatAction((code, token) => api.setMode(code, token, "pass_along")),
        onLeavePassAlong: () => seatAction((code, token) => api.setMode(code, token, "waiting")),
        // "Play the computer": the difficulty comes from the dialog and is remembered for next time.
        getComputerLevel: () => readChoice(choiceStorage).level,
        onPlayComputerWhileWaiting: (level) => {
          writeChoice(choiceStorage, { ...readChoice(choiceStorage), level });
          return seatAction((code, token) => api.setMode(code, token, "computer", level));
        },
        // Issue #2: the computer takes over from the opponent who left, at the level chosen in the dialog.
        onReplaceLeftOpponent: (level) => {
          writeChoice(choiceStorage, { ...readChoice(choiceStorage), level });
          return seatAction((code, token) => api.replaceOpponent(code, token, level));
        },
        onSwitchSide: (colour) => seatAction((code, token) => api.switchSide(code, token, colour)),
        onAnswerRequest: answerRequest,
        onAskTakeover: askTakeover,
        onTakeback: () => versionedAction((code, token, version) => api.takeback(code, token, version)),
        onResign: () => versionedAction((code, token, version) => api.resign(code, token, version)),
        onHint: requestHint,
        onComputerRetry: retryComputer,
        onSavePosition: savePosition,
        onOpenSaved: () => {
          navigate("/learn/saved");
          showHub("saved");
        },
        onResetPosition: () => versionedAction((code, token, version) => api.resetPosition(code, token, version)),
        onWatchPause: (paused) => {
          watchUi.paused = paused;
          if (paused && watchUi.timer !== null) {
            win.clearTimeout(watchUi.timer);
            watchUi.timer = null;
          }
          redrawGame();
          maybeWatchStep();
        },
        onWatchStep: () => callWatchMove(),
        onTakeOver: (colour) => seatAction((code, token) => api.takeOverSide(code, token, colour)),
        onBackToGames: () => {
          if (win.location.pathname !== "/") win.history.pushState(null, "", "/");
          goLobby();
          refreshLobbyGames();
        },
        onShareResult: shareResult,
        onShareLink: shareInvite,
        onStartNew: startGame,
        onTurnOnNotifications: turnOnNotifications,
        onDismissNotice: closeReminder,
        onContinueLink: makeContinueLink,
        onCopy: (text) => copyText(text, { navigator: win.navigator }),
        blunderTip,
        lessonsMount: (element) => callSafely("lessonsMount", element, { getSnapshot: () => state.snapshot }),
      });
    if (kind === "game") notify.attachBanner(ui.notifyBanner);
    screen = { kind, ui };
    return ui;
  }

  /** Focus one board square (the blunder tip returns focus to the move's from-square). */
  function focusSquare(square) {
    const game = screen && screen.kind === "game" ? screen.ui : null;
    const button = game ? game.boardRoot.querySelector(`button.sq[data-square="${square}"]`) : null;
    if (button) button.focus({ preventScroll: true });
    else if (game) game.focusBoard();
  }

  function currentView() {
    return viewModel(state.snapshot, {
      connection: state.connection,
      watching: state.watching,
      notices: state.notices,
      hintPending: computerUi.hintPending,
      hint: computerUi.hint,
      noAnswer: computerUi.noAnswer,
      takeover: takeover ? { phase: takeover.phase } : null,
      watchPaused: watchUi.paused,
      bestLine: watchUi.line,
      offline: win.navigator.onLine === false || localPlay.isWaiting(state.code),
    });
  }

  function viewerColour() {
    return state.snapshot && !state.watching ? state.snapshot.colour || null : null;
  }

  function announce(text) {
    if (!text) return;
    announcer.textContent = "";
    win.setTimeout(() => { announcer.textContent = text; }, 30);
  }

  function clearEnd() {
    if (endRun) endRun.clear();
    endRun = null;
    endPhase = null;
  }

  function drawGame(game) {
    const view = currentView();
    game.render(view, { endPhase });
    return view;
  }

  function startEnd(game, view, instant) {
    endPhase = "sequence";
    endRun = playWinSequence({
      boardRoot: game.boardRoot,
      resultCell: game.resultCell,
      resultText: view.scoresheet.result || "",
      winner: winnerOf(state.snapshot.result),
      celebrate: state.snapshot.mode !== "pass_along" && !state.watching && viewerColour() === winnerOf(state.snapshot.result),
      instant,
      onReveal: () => {
        endPhase = "shown";
        if (screen && screen.kind === "game") drawGame(screen.ui);
      },
    });
  }

  function renderRoom(previous) {
    const game = showScreen("game");
    topbar?.classList.add("is-room");
    roomBar.hidden = isLocalCode(state.code); // no room yet: nothing to share
    roomCode.textContent = state.code;
    roomCode.setAttribute("aria-label", `Room code ${state.code}`);
    doc.title = isLocalCode(state.code) ? "Pass-along — JustChess" : `Room ${state.code} — JustChess`;
    // P2 U4: nobody to invite against the computer, unless it only stands in for a friend.
    shareButton.hidden = Boolean(state.snapshot && state.snapshot.mode === "computer" && !state.snapshot.standIn);
    if (!state.snapshot) {
      if (joiner) game.renderJoiner(joiner.text, { waiting: joiner.waiting });
      else game.renderJoining(state.code);
      return;
    }
    const snapshotChanged = state.snapshot !== previous.snapshot;
    if (snapshotChanged && state.transition === "newGame") clearEnd();
    const finished = state.snapshot.status === "finished";
    let sequence = null;
    if (finished && endPhase === null) sequence = state.transition === "ended" ? "animate" : "instant";
    if (!finished && endPhase !== null) clearEnd();
    if (sequence) endPhase = "sequence";
    if (snapshotChanged) {
      noteComputerSnapshot(state.snapshot);
      followSeatSlot(state.code, state.snapshot);
    }
    const view = drawGame(game);
    if (sequence) startEnd(game, view, sequence === "instant");
    if (snapshotChanged) {
      if (shareDialog.isOpen) shareDialog.open(shareDialogState()); // e.g. the opponent joined: refresh the text
      blunderTip.supersede(state.snapshot);
      announce(announcement(previous.snapshot, state.snapshot, viewerColour()));
      if (view.yourMove && !wasYourMove) game.showBanner(true);
      if (state.transition === "newGame") game.focusBoard();
      callSafely("onSnapshot", state.snapshot, view);
      maybeResumeComputer();
      maybeWatchStep();
      maybeBestLine();
    }
    wasYourMove = view.yourMove;
  }

  function renderLobbyView() {
    const lobby = showScreen("lobby");
    topbar?.classList.remove("is-room");
    roomBar.hidden = true;
    shareDialog.close();
    doc.title = LOBBY_TITLE;
    lobby.update({ error: state.lobby.error, code: state.lobby.code });
  }

  /** A snapshot from the server: pass-along moves made here and not sent yet stay on the board. */
  function receive(snapshot) {
    const shown = localPlay.take(snapshot);
    if (shown) dispatch({ type: "snapshot", snapshot: shown });
  }

  function dispatch(event) {
    const previous = state;
    state = reduce(state, event);
    if (state === previous) return;
    if (state.view === "lobby" || state.view === "notFound") {
      if (liveRoom) closeRoom();
      renderLobbyView();
    } else {
      renderRoom(previous);
    }
    syncLive();
  }

  // --- rooms --------------------------------------------------------------------

  function stopJoiner() {
    if (joiner && joiner.poller) joiner.poller.stop();
    joiner = null;
  }

  /** P2 U3 W3/W4: show the joiner's text on the game screen (no snapshot: this device holds no seat). */
  function showJoiner(text, waiting) {
    joiner = { ...(joiner || {}), text, waiting };
    if (screen && screen.kind === "game" && !state.snapshot) screen.ui.renderJoiner(text, { waiting });
  }

  /** P2 U3 W4: poll the request every 3 s while visible; accepted opens the room again as seat B. */
  function startJoiner(code, requestToken, generation, colour = null) {
    showJoiner(waitingText(colour), true);
    const poller = createJoinerPoller({
      intervalMs: clientGameplay().joinPollMs, // gameplay.yaml, 3 s built in
      check: () => api.requestStatus(code, requestToken),
      onChange: ({ phase, slot }) => {
        if (generation !== roomGeneration) return;
        const seat = settleRequest({ seats, requests, code, requestToken, status: phase, slot });
        poller.stop();
        if (seat) {
          stopJoiner();
          player.attach(code, seat.token).finally(() => openRoom(code, null, { returning: false }));
          return;
        }
        showJoiner(JOINER_TEXT[phase] || JOINER_TEXT.unknown, false);
      },
    });
    joiner.poller = poller;
    poller.setHidden(Boolean(doc.hidden));
    poller.start();
  }

  doc.addEventListener("visibilitychange", () => {
    if (joiner && joiner.poller) joiner.poller.setHidden(Boolean(doc.hidden));
    if (takeover && takeover.poller) takeover.poller.setHidden(Boolean(doc.hidden));
  });

  // --- 2026-11-23: a watcher asks to play; a seated player answers ------------------

  function stopTakeover() {
    if (takeover && takeover.poller) takeover.poller.stop();
    takeover = null;
  }

  function setTakeover(phase) {
    if (takeover) takeover.phase = phase;
    else takeover = { phase, poller: null };
    if (screen && screen.kind === "game" && state.snapshot) drawGame(screen.ui);
  }

  /** "Ask to play": ask once, then poll like a joiner; accepted opens the room again in the seat it gave. */
  async function askTakeover() {
    const code = state.code;
    if (!code || roomToken || (takeover && takeover.poller)) return;
    const generation = roomGeneration;
    const answer = await api.askTakeover(code, requests.get(code));
    if (generation !== roomGeneration) return;
    if (!(answer.ok && answer.data && answer.data.requestPending)) {
      const refusal = refusalKind(answer);
      if (refusal) setTakeover(refusal);
      else if (screen && screen.kind === "game") screen.ui.flash(answer.message || NETWORK_MESSAGE);
      return;
    }
    const requestToken = answer.data.requestToken;
    try {
      requests.set(code, requestToken);
    } catch (error) {
      console.error("JustChess: the takeover answer was not valid", error && error.name);
      return;
    }
    setTakeover("waiting");
    const poller = createJoinerPoller({
      intervalMs: clientGameplay().joinPollMs,
      check: () => api.requestStatus(code, requestToken),
      onChange: ({ phase, slot }) => {
        if (generation !== roomGeneration) return;
        poller.stop();
        const seat = settleRequest({ seats, requests, code, requestToken, status: phase, slot });
        takeover.poller = null;
        setTakeover(phase);
        if (seat) player.attach(code, seat.token).finally(() => openRoom(code, null, { returning: false }));
      },
    });
    takeover.poller = poller;
    poller.setHidden(Boolean(doc.hidden));
    poller.start();
  }

  /** The request banner: Accept / Decline, or for a takeover one of "opponent", "switch", "watch". */
  async function answerRequest(accept, choice = null) {
    const giving = accept && choice === "watch";
    if (giving) handingOver = true;
    await seatAction((code, token) => api.answerRequest(code, token, accept, choice)).finally(() => {
      if (giving && roomToken && state.snapshot && !state.snapshot.slot) handOver();
      handingOver = false;
    });
  }

  /** This device gave its own seat away: forget it and watch (the socket may already have said so). */
  function handOver() {
    if (state.code) seats.remove(state.code);
    roomToken = null;
    notify.setSeat(null);
    watchOnly();
    dispatch({ type: "seatMoved", notice: "handedOver" });
  }

  function closeRoom() {
    roomGeneration += 1;
    if (computerUi.timer !== null) win.clearTimeout(computerUi.timer);
    computerUi = freshComputerUi();
    if (watchUi.timer !== null) win.clearTimeout(watchUi.timer);
    watchUi = freshWatchUi();
    shareButton.hidden = false;
    stopJoiner();
    stopTakeover();
    blunderTip.close();
    if (live) live.close();
    live = null;
    liveRoom = null;
    roomToken = null;
    notify.setSeat(null);
    wasYourMove = false;
    clearEnd();
  }

  function connectLive(code, token, generation) {
    if (generation !== roomGeneration) return;
    liveRoom = { code, token };
    syncLive();
  }

  /**
   * 2026-12-27: pass-along is played on this device, so it needs no socket (an open one keeps the
   * database awake), unless the seat is gone and it only watches, or a friend may be asking to join: a request waits, or the link was shared
   * from here. Without one, a request shows with the next move, or when the page is shown again.
   */
  function needsLive() {
    return state.watching || !covers(state.snapshot) || Boolean(state.snapshot.joinRequest) || linkWasShared(state.code);
  }

  function syncLive() {
    if (!liveRoom) return;
    if (needsLive()) {
      if (!live) startLive(liveRoom);
    } else if (live) {
      live.close();
      live = null;
      dispatch({ type: "connection", value: "open" });
    }
  }

  /** This device holds no seat any more: its socket only watches. */
  function watchOnly() {
    if (liveRoom) liveRoom.token = null;
    if (live) live.setToken(null);
  }

  /** Read a pass-along room that has no socket once: a join request may wait there. */
  async function readQuietRoom() {
    if (!liveRoom || live || !roomToken) return;
    const generation = roomGeneration;
    const read = await api.state(liveRoom.code, roomToken);
    if (generation === roomGeneration && read.ok) receive(read.data);
  }

  function linkWasShared(code) {
    try {
      return JSON.parse(win.sessionStorage.getItem(SHARED_KEY) || "[]").includes(code);
    } catch {
      return true; // not known: stay reachable
    }
  }

  function noteLinkShared(code) {
    if (linkWasShared(code)) return;
    try {
      const codes = JSON.parse(win.sessionStorage.getItem(SHARED_KEY) || "[]");
      win.sessionStorage.setItem(SHARED_KEY, JSON.stringify([...codes, code].slice(-50)));
    } catch {
      /* without storage linkWasShared answers true */
    }
  }

  // --- the notifications reminder (2026-12-27) ---------------------------------------

  /** Back in a game after being away: without notifications this player missed what happened. */
  function remindOfNotifications() {
    const key = remindersClosed.has(state.code) ? null : notify.reminder(state.snapshot);
    if (key) dispatch({ type: "notice", notice: { key } });
  }

  function closeReminder(key) {
    remindersClosed.add(state.code);
    dispatch({ type: "dismissNotice", key });
  }

  /** Called inside the click: the browser only then lets a page ask for permission. */
  async function turnOnNotifications(key) {
    let on = false;
    try {
      on = await notify.toggle(true);
    } catch (error) {
      console.warn("JustChess: notifications could not be turned on", error && error.message);
    }
    settings.set("notifications", on);
    dispatch({ type: "dismissNotice", key });
    if (on) game()?.flash("Notifications are on");
    else if (notify.reminder(state.snapshot) === "notificationsBlocked") remindOfNotifications(); // say how to allow them
  }

  const game = () => (screen && screen.kind === "game" ? screen.ui : null);

  function startLive({ code, token }) {
    const { hiddenPauseMs, idlePauseMs } = clientGameplay();
    live = createLive({
      url: socketUrl(win.location, code),
      token,
      WebSocketImpl,
      activity,
      hiddenPauseMs,
      idlePauseMs,
      onReturn: remindOfNotifications,
      onState: receive,
      onSeatMoved: () => {
        if (roomToken === null) return; // already watching (this device handed its seat over)
        seats.remove(code);
        localPlay.forget(code);
        roomToken = null;
        if (liveRoom) liveRoom.token = null;
        notify.setSeat(null);
        dispatch(handingOver ? { type: "seatMoved", notice: "handedOver" } : { type: "seatMoved" });
      },
      onConnection: (value) => {
        dispatch({ type: "connection", value });
        if (value !== "open") return;
        localPlay.wake();
        maybeResumeComputer(); // what the computer still had to do when the page went to rest
        maybeWatchStep();
      },
      onNotFound: () => {
        seats.remove(code);
        localPlay.forget(code);
        dispatch({ type: "notFound" });
      },
      onComputer: ({ state: computerState, queuePosition }) => {
        const snapshot = state.snapshot;
        if (!snapshot || !snapshot.computer) return; // BR7.2: the status updates in place, same version
        dispatch({ type: "snapshot", snapshot: { ...snapshot, computer: { ...snapshot.computer, state: computerState, queuePosition } } });
      },
      onTakeback: () => {
        computerUi.hint = null;
      },
    });
  }

  /**
   * Issue #2 (FR2.2, FR2.3): when the computer takes over from a player who left seat A,
   * the remaining player's token moves from seat B to seat A. The snapshot shows the slot
   * this device now holds; the stored seat and the notification seat follow it.
   */
  function followSeatSlot(code, snapshot) {
    if (!code || !roomToken || !snapshot || (snapshot.slot !== "A" && snapshot.slot !== "B")) return;
    const stored = seats.get(code);
    if (!stored || stored.token !== roomToken || stored.slot === snapshot.slot) return;
    storeSeat(code, { token: roomToken, slot: snapshot.slot });
    notify.setSeat({ code, token: roomToken, slot: snapshot.slot });
  }

  function storeSeat(code, seat) {
    try {
      seats.set(code, seat);
    } catch (error) {
      console.error("JustChess: the seat answer was not valid", error);
    }
  }

  async function openRoom(code, created = null, { returning = !created } = {}) {
    closeRoom();
    const cameBack = returning && !reloaded && Boolean(seats.get(code));
    reloaded = false;
    const generation = roomGeneration;
    const continueToken = parseContinueFragment(win.location.hash);
    if (win.location.hash) win.history.replaceState(null, "", `/r/${code}`);
    dispatch({ type: "route", code });

    // A pass-along game kept on this device shows at once, also without a connection.
    const kept = created || continueToken ? null : localPlay.get(code);
    const keptSeat = kept ? seats.get(code) : null;
    if (keptSeat) {
      roomToken = keptSeat.token;
      dispatch({ type: "joined", slot: keptSeat.slot });
      dispatch({ type: "snapshot", snapshot: kept });
      await playerReady;
      if (generation !== roomGeneration) return;
    }

    const entered = await enterRoom({
      api,
      seats,
      code,
      created,
      continueToken,
      isCurrent: () => generation === roomGeneration,
      notify: (notice) => dispatch({ type: "notice", notice }),
      requests,
    });
    if (entered.kind === "stale") return;
    if (entered.kind !== "joined" && entered.kind !== "failed") localPlay.forget(code); // no seat here any more
    switch (entered.kind) {
      case "request": // P2 U3 W2: a pass-along room; wait for the creator's answer
        startJoiner(code, entered.requestToken, generation, entered.colour);
        return;
      case "refused":
        showJoiner(JOINER_TEXT[entered.reason] || JOINER_TEXT.unknown, false);
        return;
      case "notFound":
        dispatch(entered.message ? { type: "notFound", message: entered.message } : { type: "notFound" });
        return;
      case "failed":
        if (keptSeat) return connectLive(code, keptSeat.token, generation); // play on; the socket keeps trying
        dispatch({ type: "joinFailed", message: entered.message });
        return;
      case "full":
        dispatch({ type: "roomFull", snapshot: entered.snapshot });
        connectLive(code, null, generation);
        return;
      default:
        break;
    }
    const { seat, notices } = entered;
    roomToken = seat.token;
    notify.setSeat({ code, token: seat.token, slot: seat.slot });
    dispatch({ type: "joined", slot: seat.slot, notices });

    const read = await api.state(code, roomToken);
    if (generation !== roomGeneration) return;
    if (read.ok) receive(read.data);
    else if (read.status === 404) return dispatch({ type: "notFound" });
    // any other failure: the socket's first state message brings the snapshot
    connectLive(code, roomToken, generation);
    if (cameBack) remindOfNotifications();
  }

  // --- pass-along without internet (2026-12-26; local/local-play.js) ----------------

  /** A game that has no room on the server yet; its address is the lobby's with a fragment. */
  function openLocalGame(code) {
    closeRoom();
    dispatch({ type: "route", code });
    dispatch({ type: "joined", slot: "A" });
    dispatch({ type: "snapshot", snapshot: localPlay.get(code) });
    localPlay.wake();
  }

  /** From the lobby without a connection: a new game (code null), or one played here before. */
  function openOfflineGame(code) {
    const target = code || localPlay.start().code;
    if (!isLocalCode(target)) return joinByCode(target);
    win.history.pushState(null, "", `/${LOCAL_HASH}${target}`);
    return openLocalGame(target);
  }

  /** The server was reached: the game now has a room, and goes on in it without a break. */
  function localGameGotRoom(from, to, token) {
    if (state.code !== from) return refreshLobbyGames();
    roomToken = token;
    win.history.replaceState(null, "", `/r/${to}`);
    dispatch({ type: "renamed", code: to });
    notify.setSeat({ code: to, token, slot: "A" });
    connectLive(to, token, roomGeneration);
  }

  /** Claim a draw or play again on this device; false when this is not a pass-along game. */
  function playHere(action, ...args) {
    if (!covers(state.snapshot) || !localPlay.get(state.code)) return false;
    try {
      dispatch({ type: "snapshot", snapshot: localPlay[action](state.code, ...args) });
      return true;
    } catch (error) {
      console.error(`JustChess: ${action} could not be done on this device`, error);
      return false;
    }
  }

  /** What only the server can do waits for the moves made here; without a connection it says so. */
  async function serverHasGame() {
    if (!localPlay.get(state.code) || await localPlay.flush(state.code)) return true;
    if (screen && screen.kind === "game") screen.ui.flash(NEEDS_INTERNET);
    return false;
  }

  function showOfflineOffer() {
    if (!screen || screen.kind !== "lobby") return;
    const unsent = localPlay.unsent().map(({ code, snapshot }) => ({ code, moves: sansOf(snapshot.moveList).length }));
    screen.ui.showOffline(win.navigator.onLine === false ? { unsent } : null);
  }

  win.addEventListener("online", () => {
    localPlay.wake();
    if (live) live.wake();
    else readQuietRoom();
    showOfflineOffer();
    redrawGame();
  });
  // A push reached this device while its page rests (sw.js): show what happened.
  win.navigator.serviceWorker?.addEventListener?.("message", ({ data }) => {
    if (!data || data.type !== "room-event" || data.code !== state.code || doc.hidden) return;
    if (live) live.wake();
    else readQuietRoom();
  });
  let hiddenAt = null;
  doc.addEventListener("visibilitychange", () => {
    if (doc.hidden) {
      hiddenAt = Date.now();
      return;
    }
    const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
    hiddenAt = null;
    if (!live && away >= clientGameplay().hiddenPauseMs) readQuietRoom();
  });
  win.addEventListener("offline", () => {
    showOfflineOffer();
    redrawGame();
  });

  function goLobby({ error = null, code = "" } = {}) {
    closeRoom();
    dispatch({ type: "route" });
    if (error) dispatch({ type: "lobbyError", message: error, code });
    showOfflineOffer();
  }

  /** Force the lobby's "Your games" list to refresh (used when coming back to the lobby). */
  function refreshLobbyGames() {
    if (screen && screen.kind === "lobby") screen.ui.refreshGames();
  }

  /** Leave any room and set the page up for one of the trainer screens. */
  function enterTrainer(title) {
    closeRoom();
    state = initialState();
    topbar?.classList.remove("is-room");
    roomBar.hidden = true;
    shareDialog.close();
    doc.title = title;
  }

  /** /learn (and /learn/tactics): the hub, optionally on one tab. */
  function showHub(tab = null) {
    enterTrainer(HUB_TITLE);
    if (screen && screen.kind === "hub") {
      if (tab) screen.ui.select(tab);
      return;
    }
    showScreen("hub", tab);
  }

  /** /learn/{id}: the lesson trainer on its own page (the id is checked by the trainer). */
  function showLesson(lessonId) {
    enterTrainer(LEARN_TITLE);
    if (screen && screen.kind === "learn") screen.ui.open(lessonId);
    else showScreen("learn", lessonId);
  }

  /** /learn/tactics/{theme}: the puzzle screen (the theme is checked by the screen). */
  function showPuzzle(theme) {
    enterTrainer(TACTICS_TITLE);
    showScreen("puzzle", theme, { force: true });
  }

  /** /learn/endgames/{id}: the endgame screen (the id is checked by the screen). */
  function showEndgame(id) {
    enterTrainer(ENDGAMES_TITLE);
    showScreen("endgame", id, { force: true });
  }

  function showLearn(lessonId) {
    if (lessonId === null) return showHub();
    if (lessonId === "tactics") return showHub("tactics");
    if (lessonId === "endgames") return showHub("endgames");
    if (lessonId === "saved") return showHub("saved");
    return showLesson(lessonId);
  }

  function openLearn() {
    win.history.pushState(null, "", "/learn");
    showHub();
  }

  function learnId(raw) {
    if (!raw) return null;
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }

  function route() {
    const path = win.location.pathname;
    const tactics = TACTICS_PATH.exec(path);
    if (tactics) return showPuzzle(learnId(tactics[1]));
    const endgame = ENDGAME_PATH.exec(path);
    if (endgame) return showEndgame(learnId(endgame[1]));
    const learn = LEARN_PATH.exec(path);
    if (learn) return showLearn(learnId(learn[1]));
    const match = /^\/r\/([^/]+)\/?$/.exec(path);
    if (!match && win.location.hash.startsWith(LOCAL_HASH)) {
      const code = win.location.hash.slice(LOCAL_HASH.length);
      if (isLocalCode(code) && localPlay.get(code)) return openLocalGame(code);
      win.history.replaceState(null, "", "/"); // it got its room meanwhile: it is in "Your games"
    }
    if (!match) return goLobby();
    let raw;
    try {
      raw = decodeURIComponent(match[1]);
    } catch {
      raw = match[1];
    }
    const code = normalizeCode(raw);
    if (!code) return goLobby({ error: INVALID_CODE_MESSAGE, code: raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) });
    if (code !== raw) win.history.replaceState(null, "", `/r/${code}${win.location.hash}`);
    return openRoom(code);
  }

  async function startGame() {
    const lobby = screen && screen.kind === "lobby" ? screen.ui : null;
    if (win.navigator.onLine === false) return showOfflineOffer();
    if (lobby) lobby.setBusy(true);
    await playerReady; // the new seat is attached to this player (issue #7: the lobby can show first)
    const created = await api.createRoom();
    if (lobby) lobby.setBusy(false);
    if (!created.ok) {
      if (lobby && created.status === 0) lobby.showOffline({ unsent: localPlay.unsent().map(({ code, snapshot }) => ({ code, moves: sansOf(snapshot.moveList).length })) });
      else if (lobby) lobby.showStartError(CREATE_FAILED);
      else if (screen && screen.kind === "game") screen.ui.flash(CREATE_FAILED);
      return;
    }
    const { code } = created.data;
    storeSeat(code, { token: created.data.token, slot: created.data.slot });
    win.history.pushState(null, "", `/r/${code}`);
    await openRoom(code, created.data);
  }

  async function joinByCode(code) {
    if (!localPlay.get(code)) await playerReady; // as startGame: join as this player
    win.history.pushState(null, "", `/r/${code}`);
    openRoom(code);
  }

  // --- play the computer (P2 U4; started from the waiting screen since 2026-11-15) ---

  /** New snapshot: drop a hint for an older version, and start counting resume calls afresh for a new position. */
  function noteComputerSnapshot(snapshot) {
    if (!snapshot || snapshot.mode !== "computer") return;
    if (computerUi.hint && computerUi.hint.version !== snapshot.version) computerUi.hint = null;
    const position = `${snapshot.game}:${snapshot.version}`;
    if (position !== computerUi.position) {
      computerUi.position = position;
      computerUi.attempts = 0;
      computerUi.lastAttemptAt = null;
      computerUi.noAnswer = false;
    }
  }

  function redrawGame() {
    if (screen && screen.kind === "game" && state.snapshot) drawGame(screen.ui);
  }

  /** BR5.4: call computer-move when the computer is to move and nothing was asked; 3 retries, 5 s apart. */
  function maybeResumeComputer() {
    if (!state.snapshot || state.watching || !roomToken || computerUi.calling || computerUi.timer !== null) return;
    if (computerUi.noAnswer || !shouldResume(state.snapshot)) return;
    const decision = nextRetry({ attempts: computerUi.attempts, lastAttemptAt: computerUi.lastAttemptAt, now: Date.now() });
    if (decision.action === "give-up") {
      computerUi.noAnswer = true;
      redrawGame();
    } else if (decision.action === "wait") {
      const generation = roomGeneration;
      computerUi.timer = win.setTimeout(() => {
        if (generation !== roomGeneration) return;
        computerUi.timer = null;
        maybeResumeComputer();
      }, decision.delayMs);
    } else {
      callComputerMove();
    }
  }

  async function callComputerMove() {
    const generation = roomGeneration;
    computerUi.calling = true;
    computerUi.attempts += 1;
    computerUi.lastAttemptAt = Date.now();
    let answer;
    try {
      answer = await api.computerMove(state.code, roomToken);
    } finally {
      if (generation === roomGeneration) computerUi.calling = false;
    }
    if (generation !== roomGeneration) return;
    if (answer.ok && answer.data && answer.data.computer && answer.data.computer.message && screen && screen.kind === "game") {
      screen.ui.flash(answer.data.computer.message); // busy: say so; the next try comes in 5 s
    }
    if (answer.ok || answer.status !== 0) handleAnswer(answer); // a network failure just counts as a try
    maybeResumeComputer(); // still idle on the computer's turn (busy, failed): the next try, or give up
  }

  // --- saved positions (2026-11-26) ---------------------------------------------

  /** FR1: save this game's current position for the player; the screen shows the notice. */
  async function savePosition() {
    if (!state.snapshot || !(await serverHasGame()) || !roomToken) return null;
    const answer = await api.savePosition(state.code, roomToken);
    return answer.ok ? { ok: true } : { ok: false, message: answer.message };
  }

  function watching() {
    const snapshot = state.snapshot;
    return Boolean(snapshot && roomToken && !state.watching && snapshot.status === "playing"
      && snapshot.origin && snapshot.origin.autoplay);
  }

  /** FR7.1: while not paused, ask for the next computer move a few seconds after the last one. */
  function maybeWatchStep() {
    if (!watching() || state.connection === "paused" || watchUi.paused || watchUi.calling || watchUi.timer !== null) return;
    if (state.snapshot.computer && state.snapshot.computer.state !== "idle") return;
    const generation = roomGeneration;
    watchUi.timer = win.setTimeout(() => {
      watchUi.timer = null;
      if (generation === roomGeneration && !watchUi.paused) callWatchMove();
    }, WATCH_DELAY_MS);
  }

  /** One computer move for whichever side is to move (Step, or the paced loop). */
  async function callWatchMove() {
    if (!watching() || watchUi.calling) return;
    const generation = roomGeneration;
    watchUi.calling = true;
    let answer;
    try {
      answer = await api.computerMove(state.code, roomToken);
    } finally {
      if (generation === roomGeneration) watchUi.calling = false;
    }
    if (generation !== roomGeneration) return;
    if (answer.ok && answer.data && answer.data.computer && answer.data.computer.message && screen && screen.kind === "game") {
      screen.ui.flash(answer.data.computer.message);
    }
    if (answer.ok || answer.status !== 0) handleAnswer(answer);
  }

  /** FR7.2: the computer's best line for the position on the board, once per position. */
  function bestLineKey() {
    return watching() ? `${state.snapshot.game}:${state.snapshot.version}:${state.snapshot.fen}` : null;
  }

  async function maybeBestLine() {
    const key = bestLineKey();
    if (key === null || key === watchUi.lineKey || watchUi.lineCalling) return;
    const generation = roomGeneration;
    watchUi.lineKey = key;
    watchUi.line = null;
    watchUi.lineCalling = true;
    let answer;
    try {
      answer = await api.bestLine(state.code, roomToken);
    } finally {
      if (generation === roomGeneration) watchUi.lineCalling = false;
    }
    if (generation !== roomGeneration) return;
    // The board may have moved on while this call was pending (Step, a move): drop the
    // stale line and ask for the current position instead (PR #4 review).
    if (bestLineKey() !== key) {
      maybeBestLine();
      return;
    }
    if (answer.ok && answer.data && Array.isArray(answer.data.line)) {
      watchUi.line = answer.data.line;
      redrawGame();
    }
  }

  /** "Try again" after "The computer didn't answer.": one more call, with a fresh count. */
  function retryComputer() {
    computerUi.noAnswer = false;
    computerUi.attempts = 0;
    computerUi.lastAttemptAt = null;
    redrawGame();
    maybeResumeComputer();
  }

  /** A seat action that needs the snapshot's version (takeback, resign). */
  async function versionedAction(request) {
    if (!state.snapshot || !(await serverHasGame())) return;
    const version = state.snapshot.version;
    await seatAction((code, token) => request(code, token, version));
  }

  /** W6: ask for a hint; draw it as an arrow until the position changes. */
  async function requestHint() {
    if (!state.code || !roomToken || !state.snapshot || computerUi.hintPending) return;
    const generation = roomGeneration;
    const version = state.snapshot.version;
    computerUi.hintPending = true;
    redrawGame();
    let answer;
    try {
      answer = await api.hint(state.code, roomToken, version);
    } finally {
      if (generation === roomGeneration) computerUi.hintPending = false;
    }
    if (generation !== roomGeneration) return;
    if (answer.ok && answer.data && answer.data.version === version) {
      computerUi.hint = { from: answer.data.from, to: answer.data.to, san: answer.data.san, version };
      redrawGame();
      if (screen && screen.kind === "game") screen.ui.flash(`Hint: ${answer.data.san}`);
      return;
    }
    redrawGame();
    if (!answer.ok) handleAnswer(answer);
  }

  // --- actions ------------------------------------------------------------------

  function forgetSeat() {
    if (state.code) seats.remove(state.code);
    roomToken = null;
    notify.setSeat(null);
    watchOnly();
    dispatch({ type: "seatLost" });
  }

  /** Apply an action's answer (room-flow.js decides): a snapshot, the seat lost, the room gone, or the message. */
  function handleAnswer(answer) {
    const outcome = actionAnswer(answer, { seats, live, code: state.code });
    if (outcome.snapshot) receive(outcome.snapshot);
    if (outcome.seatLost) {
      roomToken = null;
      if (liveRoom) liveRoom.token = null;
      notify.setSeat(null);
      dispatch({ type: "seatLost" });
      return;
    }
    if (outcome.notFound) {
      dispatch({ type: "notFound" });
      return;
    }
    if (outcome.flash && screen && screen.kind === "game") screen.ui.flash(outcome.flash);
  }

  async function seatAction(request) {
    if (!state.code) return;
    const generation = roomGeneration;
    if (!(await serverHasGame()) || generation !== roomGeneration || !roomToken) return;
    const answer = await request(state.code, roomToken);
    if (generation !== roomGeneration) return;
    handleAnswer(answer);
  }

  async function onMove(uci) {
    const game = screen && screen.kind === "game" ? screen.ui : null;
    const snapshot = state.snapshot;
    const generation = roomGeneration;
    if (!game || !snapshot || (!roomToken && !isLocalCode(state.code))) {
      if (game) game.board.reject();
      return;
    }
    if (covers(snapshot) && localPlay.get(state.code)) return moveHere(game, uci, snapshot);
    try {
      const result = await submitMove({
        api, code: state.code, token: roomToken, uci, snapshot, isCurrent: () => generation === roomGeneration,
      });
      if (result.kind === "stale") return;
      if (result.kind === "refused") {
        applyRefusal(result, {
          board: game.board,
          flash: (message) => game.flash(message),
          // a newer snapshot from the check goes through the same path as a 409 move answer
          applySnapshot: (newer) => handleAnswer({ ok: false, status: 409, message: null, snapshot: newer }),
        });
        return;
      }
      handleAnswer(result.answer);
    } catch (error) {
      console.error(`JustChess: the move ${uci} could not be sent`, error);
      game.flash(NETWORK_MESSAGE);
    } finally {
      if (screen && screen.ui === game && game.board.mode === "pending") game.board.reject();
    }
  }

  /** Pass-along: check, then play the move on this device; it is sent to the server from there. */
  async function moveHere(game, uci, snapshot) {
    const generation = roomGeneration;
    const verdict = await runBeforeMove(uci, snapshot);
    if (generation !== roomGeneration) return;
    if (!verdict.allowed) applyRefusal({ message: verdict.message }, { board: game.board, flash: (message) => game.flash(message) });
    else if (state.snapshot.game !== snapshot.game || state.snapshot.fen !== snapshot.fen || !playHere("play", uci)) game.board.reject();
  }

  async function makeContinueLink() {
    if (covers(state.snapshot) && !(await serverHasGame())) return { ok: false, message: NEEDS_INTERNET };
    if (!state.code || !roomToken) return { ok: false, message: "Only a seated player can make a continue link." };
    const answer = await api.continueLink(state.code, roomToken);
    if (answer.ok) { // the other device may take this seat any moment
      noteLinkShared(state.code);
      syncLive();
    }
    if (answer.ok && answer.data && typeof answer.data.continueToken === "string") {
      return { ok: true, url: continueUrl(origin, state.code, answer.data.continueToken) };
    }
    if (answer.status === 403 && answer.message === SEAT_REFUSED) forgetSeat();
    return { ok: false, message: answer.status === 0 ? NETWORK_MESSAGE : "Couldn't make a link. Try again." };
  }

  /** BR3.6: the colour whoever joins will play: the empty seat's colour, else the viewer's opposite. */
  function joinerColour(snapshot) {
    const seats = snapshot && snapshot.seats ? Object.values(snapshot.seats) : [];
    const empty = seats.find((seat) => seat && seat.presence === "empty" && (seat.colour === "white" || seat.colour === "black"));
    if (empty) return empty.colour;
    if (snapshot && snapshot.colour === "white") return "black";
    if (snapshot && snapshot.colour === "black") return "white";
    return "black";
  }

  function shareDialogState() {
    const snapshot = state.snapshot;
    return { url: inviteUrl(origin, state.code), waiting: Boolean(snapshot && snapshot.status === "waiting"), colour: joinerColour(snapshot) };
  }

  /** BR3.1: Share opens the dialog over an unchanged game screen. */
  function shareInvite() {
    if (!state.code) return;
    noteLinkShared(state.code);
    syncLive();
    shareDialog.open(shareDialogState());
  }

  async function shareResult() {
    if (!state.snapshot || !state.code) return;
    const view = currentView();
    if (!view.overlay) return;
    const url = inviteUrl(origin, state.code);
    const game = screen && screen.kind === "game" ? screen.ui : null;
    if (chooseShareMethod(win.navigator) === "share") {
      await shareLink({ url, title: "JustChess", text: view.overlay.shareText }, { navigator: win.navigator });
      return;
    }
    const line = `${view.overlay.shareText}: ${url}`;
    const outcome = await copyText(line, { navigator: win.navigator });
    // No clipboard: the line is shown in the overlay to copy by hand (the old inline field is gone).
    game?.overlay.setMessage(outcome === "copied" ? "Result copied" : line);
  }

  // --- wiring -------------------------------------------------------------------

  shareButton.addEventListener("click", shareInvite);
  homeLink?.addEventListener("click", (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (win.location.pathname !== "/") win.history.pushState(null, "", "/");
    goLobby();
    refreshLobbyGames(); // the room just left may have moved on: fetch the list now, past the 30 s cap
  });
  win.addEventListener("popstate", () => route());
  settings.subscribe((key, value) => {
    if (key === "notifications" && value) dispatch({ type: "dismissNotice", key: "notificationsOff" });
    if (key === "labels" && screen && screen.kind === "lobby") screen.ui.setLabels(value);
  });

  const recovery = recoveryFragment(win.location.hash) || (win.location.hash.startsWith("#player=") ? "invalid" : null);
  if (win.location.hash.startsWith("#player=")) win.history.replaceState(null, "", win.location.pathname + win.location.search);
  playerReady = player.init(recovery).finally(() => playerFooter.render());
  const roomPath = /^\/r\/([^/]+)\/?$/.exec(win.location.pathname);
  keepOffline(win); // the pages open without internet from now on
  if (!recovery && (win.location.pathname === "/" || (roomPath && localPlay.get(roomPath[1])))) {
    // Issue #7: the lobby shows at once; the player check (which can add this player's games
    // from other devices) finishes in the background, then "Your games" refreshes.
    route();
    playerReady.finally(() => {
      refreshLobbyGames();
      localPlay.wake();
    });
  } else {
    playerReady.finally(() => {
      route();
      localPlay.wake();
    }); // rooms, trainers and recovery need the player first
  }

  return {
    get state() {
      return state;
    },
  };
}

if (typeof document !== "undefined" && document.getElementById("app")) {
  try {
    startApp();
  } catch (error) {
    console.error("JustChess could not start", error);
    const main = document.getElementById("app");
    if (main) main.textContent = "JustChess could not start. Reload the page to try again.";
  }
}
