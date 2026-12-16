import { LOCALE_STORAGE_KEY, routing } from './routing';

/**
 * Runs in the `/` chooser's <head>: sends the visitor to the language they chose
 * before, else to the first of their browser languages that Suhuf offers, else English.
 * Visitors without JavaScript (and crawlers) see the chooser's links instead.
 */
export const localeRedirectScript = `(function(){var l=${JSON.stringify(routing.locales)},s=null;try{s=localStorage.getItem(${JSON.stringify(LOCALE_STORAGE_KEY)})}catch(e){}if(l.indexOf(s)<0){s=null;var p=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||""];for(var i=0;i<p.length&&!s;i++){var c=String(p[i]).toLowerCase().split("-")[0];if(l.indexOf(c)>=0)s=c}}location.replace("/"+(s||"en")+"/")})()`;
