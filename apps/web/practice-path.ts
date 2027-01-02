/** The ordinary service keeps its room URLs and storage verbatim; only the
 * separate loopback practice listener serves this entry point. */
export const practiceMode = typeof location !== 'undefined' && (location.pathname==='/practice'||location.pathname==='/practice/');
export const roomApiPath=(code:string)=>(practiceMode?'/api/practice/sessions/':'/api/rooms/')+code;
export const sessionStorageKey=practiceMode?'techlab-practice-session':'techlab-session';
export const enterApiPath=(operation:string)=>(practiceMode?'/api/practice/':'/api/')+operation;
