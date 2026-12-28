// Centralizes interactive room focus modes (monitor, notebook, window, upliance, photo, workBoard, notes)
// along with monitor-return history, keyboard focus restoration, and mutual-exclusion transitions.
import { useCallback, useEffect, useRef, useState } from 'react';
import { NOTEBOOK_PAGES } from './notebookPages';

export default function useRoomFocus({
  cityReady,
  aimingPaper,
  stickyNotes,
  setWearingGlasses,
  setHoverLabel,
  roomActions,
  enterButton,
  noteEditorRef,
}) {
  const notebookText = useRef(null);
  const returnFocus = useRef(null);
  const windowBack = useRef(null);
  const desktopRef = useRef(null);
  const exitButton = useRef(null);
  const uplianceBack = useRef(null);
  const photoDismiss = useRef(null);
  const workBoardDismiss = useRef(null);

  const uplianceReturnToMonitor = useRef(false);
  const notebookReturnToMonitor = useRef(false);
  const notesReturnToMonitor = useRef(false);
  const windowReturnToMonitor = useRef(false);
  const workBoardReturnToMonitor = useRef(false);
  const monitorReturnFocus = useRef(null);

  const [notebookOpen, setNotebookOpen] = useState(false);
  const [notebookLoaded, setNotebookLoaded] = useState(false);
  const [notebook, setNotebook] = useState(false);
  const [notebookPage, setNotebookPage] = useState(0);

  const [upliance, setUpliance] = useState(null);
  const [upliancePage, setUpliancePage] = useState(0);
  const [uplianceArrived, setUplianceArrived] = useState(false);

  const [photo, setPhoto] = useState(false);
  const [workBoard, setWorkBoard] = useState(false);
  const [workBoardTile, setWorkBoardTile] = useState(null);
  const [workBoardOpenDetail, setWorkBoardOpenDetail] = useState(null);
  const [workBoardDetail, setWorkBoardDetail] = useState(null);

  const [outside, setOutside] = useState(false);
  const [entered, setEntered] = useState(false);
  const [desktop, setDesktop] = useState(false);
  const [roomResetKey, setRoomResetKey] = useState(0);

  const focused = !!(photo || workBoard || entered || outside || notebook || upliance || stickyNotes.editor || stickyNotes.placing);

  useEffect(() => { if (uplianceArrived && upliance) uplianceBack.current?.focus(); }, [uplianceArrived, upliance]);
  useEffect(() => { if (photo) photoDismiss.current?.focus(); }, [photo]);
  useEffect(() => { if (workBoard) workBoardDismiss.current?.focus(); }, [workBoard]);
  useEffect(() => { if (outside) windowBack.current?.focus(); }, [outside]);
  useEffect(() => { if (notebook) notebookText.current?.focus(); }, [notebook]);

  useEffect(() => {
    if (!desktop) return;
    const target = monitorReturnFocus.current;
    monitorReturnFocus.current = null;
    if (target?.isConnected) target.focus({ preventScroll: true });
    else exitButton.current?.focus();
  }, [desktop]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('cozy-notebook') || 'null');
      if (saved && Number.isInteger(saved.page) && saved.page >= 0 && saved.page < NOTEBOOK_PAGES.length) {
        setNotebookPage(saved.page);
        setNotebookOpen(saved.open === true);
      }
    } catch {}
    setNotebookLoaded(true);
  }, []);

  useEffect(() => {
    if (!notebookLoaded) return;
    try { localStorage.setItem('cozy-notebook', JSON.stringify({ open: notebookOpen, page: notebookPage })); } catch {}
  }, [notebookLoaded, notebookOpen, notebookPage]);

  useEffect(() => {
    if (!notesReturnToMonitor.current || stickyNotes.editor || stickyNotes.placing) return;
    notesReturnToMonitor.current = false;
    setDesktop(false);
    setEntered(true);
  }, [stickyNotes.editor, stickyNotes.placing]);

  const rememberFocus = useCallback(() => {
    returnFocus.current = document.activeElement;
    setHoverLabel('');
  }, [setHoverLabel]);

  const restoreFocus = useCallback(() => requestAnimationFrame(() => {
    const target = returnFocus.current;
    if (target?.isConnected && target !== document.body) target.focus();
    else enterButton.current?.focus();
  }), [enterButton]);

  const hasExclusiveFocus = photo || workBoard || entered || outside || notebook || upliance;

  const openNotebook = () => {
    if (hasExclusiveFocus) return;
    rememberFocus();
    setNotebookOpen(true);
    setNotebook(true);
  };
  const openMonitor = () => {
    if (hasExclusiveFocus) return;
    rememberFocus();
    setWearingGlasses(false);
    setEntered(true);
  };
  const openWindow = () => {
    if (!cityReady) { window.dispatchEvent(new CustomEvent('cursor-loading-pulse')); return; }
    if (hasExclusiveFocus) return;
    rememberFocus();
    setOutside(true);
  };
  const openPhoto = () => {
    if (hasExclusiveFocus || stickyNotes.editor || stickyNotes.placing) return;
    rememberFocus();
    setPhoto(true);
  };
  const closePhoto = () => { setPhoto(false); restoreFocus(); };

  const openWorkBoard = () => {
    if (hasExclusiveFocus || aimingPaper) return;
    rememberFocus();
    setWorkBoardOpenDetail(null);
    setWorkBoardTile(null);
    setWorkBoard(true);
  };
  const closeWorkBoard = () => {
    const returnToMonitor = workBoardReturnToMonitor.current;
    workBoardReturnToMonitor.current = false;
    setWorkBoard(false);
    setWorkBoardTile(null);
    setWorkBoardOpenDetail(null);
    if (returnToMonitor) { setDesktop(false); setEntered(true); }
    else restoreFocus();
  };

  const leaveNotebook = () => {
    const returnToMonitor = notebookReturnToMonitor.current;
    notebookReturnToMonitor.current = false;
    setNotebook(false);
    if (returnToMonitor) { setDesktop(false); setEntered(true); }
    else restoreFocus();
  };

  const leave = () => {
    setDesktop(false);
    setEntered(false);
    setRoomResetKey(value => value + 1);
    restoreFocus();
  };

  const closeUpliance = () => {
    const returnToMonitor = uplianceReturnToMonitor.current;
    uplianceReturnToMonitor.current = false;
    setUpliance(null);
    setUplianceArrived(false);
    if (returnToMonitor) { setDesktop(false); setEntered(true); }
    restoreFocus();
  };

  const openUplianceFromWorkBoard = () => {
    const fromMonitor = workBoardReturnToMonitor.current;
    workBoardReturnToMonitor.current = false;
    uplianceReturnToMonitor.current = fromMonitor;
    setWorkBoard(false);
    setWorkBoardTile(null);
    setWorkBoardOpenDetail(null);
    setHoverLabel('');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      roomActions.current.get('upliance')?.();
    }));
  };

  const openUplianceFromMonitor = () => {
    monitorReturnFocus.current = document.activeElement;
    uplianceReturnToMonitor.current = true;
    setDesktop(false);
    setEntered(false);
    setHoverLabel('');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      enterButton.current?.focus({ preventScroll: true });
      roomActions.current.get('upliance')?.();
    }));
  };

  const openNotebookFromMonitor = () => {
    monitorReturnFocus.current = document.activeElement;
    notebookReturnToMonitor.current = true;
    setDesktop(false);
    setEntered(false);
    setHoverLabel('');
    setNotebookOpen(true);
    setNotebook(true);
  };

  const openNotesFromMonitor = (note = null) => {
    monitorReturnFocus.current = document.activeElement;
    notesReturnToMonitor.current = true;
    setDesktop(false);
    setEntered(false);
    setHoverLabel('');
    stickyNotes.edit(note);
    requestAnimationFrame(() => requestAnimationFrame(() => noteEditorRef.current?.querySelector('textarea')?.focus({ preventScroll: true })));
  };

  const openWindowFromMonitor = () => {
    if (!cityReady) { window.dispatchEvent(new CustomEvent('cursor-loading-pulse')); return; }
    monitorReturnFocus.current = document.activeElement;
    windowReturnToMonitor.current = true;
    setDesktop(false);
    setEntered(false);
    setHoverLabel('');
    setOutside(true);
  };

  const openWorkBoardFromMonitor = (id, openDetail = false) => {
    monitorReturnFocus.current = document.activeElement;
    workBoardReturnToMonitor.current = true;
    setWorkBoardOpenDetail(openDetail ? id : null);
    setWorkBoardTile(id);
    setDesktop(false);
    setEntered(false);
    setHoverLabel('');
    setWorkBoard(true);
  };

  const selectWorkBoardTile = id => {
    setWorkBoardTile(id);
    if (!workBoardReturnToMonitor.current) return;
    workBoardReturnToMonitor.current = false;
    setWorkBoardOpenDetail(null);
    setWorkBoardDetail({ id, at: Date.now() });
    setWorkBoard(false);
    setDesktop(false);
    setEntered(true);
  };

  const leaveWindow = () => {
    const returnToMonitor = windowReturnToMonitor.current;
    windowReturnToMonitor.current = false;
    workBoardReturnToMonitor.current = false;
    setOutside(false);
    if (returnToMonitor) { setDesktop(false); setEntered(true); }
    else restoreFocus();
  };

  const zoomOutOfFocus = () => {
    if (photo) closePhoto();
    else if (workBoard) closeWorkBoard();
    else if (upliance) closeUpliance();
    else if (stickyNotes.editor || stickyNotes.placing) stickyNotes.cancel();
    else if (notebook) leaveNotebook();
    else if (outside) leaveWindow();
    else if (entered) leave();
  };

  const clearAllFocus = () => {
    uplianceReturnToMonitor.current = false;
    notebookReturnToMonitor.current = false;
    notesReturnToMonitor.current = false;
    windowReturnToMonitor.current = false;
    workBoardReturnToMonitor.current = false;
    monitorReturnFocus.current = null;
    setPhoto(false);
    setWorkBoard(false);
    setWorkBoardTile(null);
    setWorkBoardOpenDetail(null);
    setDesktop(false);
    setEntered(false);
    setOutside(false);
    setNotebook(false);
    setUpliance(null);
    setUplianceArrived(false);
    stickyNotes.cancel(true);
    restoreFocus();
  };

  return {
    focused,
    returnFocus,
    notebookText,
    windowBack,
    desktopRef,
    exitButton,
    uplianceBack,
    photoDismiss,
    workBoardDismiss,
    uplianceReturnToMonitor,
    notebookReturnToMonitor,
    windowReturnToMonitor,
    workBoardReturnToMonitor,
    notebookOpen, setNotebookOpen,
    notebook, setNotebook,
    notebookPage, setNotebookPage,
    upliance, setUpliance,
    upliancePage, setUpliancePage,
    uplianceArrived, setUplianceArrived,
    photo, setPhoto,
    workBoard, setWorkBoard,
    workBoardTile, setWorkBoardTile,
    workBoardOpenDetail,
    workBoardDetail, setWorkBoardDetail,
    outside, setOutside,
    entered, setEntered,
    desktop, setDesktop,
    roomResetKey, setRoomResetKey,
    openNotebook, openMonitor, openWindow, openPhoto, closePhoto,
    openWorkBoard, closeWorkBoard, leaveNotebook, leave, closeUpliance,
    openUplianceFromWorkBoard, openUplianceFromMonitor, openNotebookFromMonitor,
    openNotesFromMonitor, openWindowFromMonitor, openWorkBoardFromMonitor,
    selectWorkBoardTile, leaveWindow, zoomOutOfFocus, clearAllFocus, rememberFocus,
  };
}
