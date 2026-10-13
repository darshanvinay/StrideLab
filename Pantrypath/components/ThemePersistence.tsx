'use client';
import { useEffect } from 'react';
export default function ThemePersistence(){useEffect(()=>{const root=document.documentElement;const apply=(theme:string)=>{root.dataset.theme=theme;localStorage.setItem('pantrypath-theme',theme)};apply(localStorage.getItem('pantrypath-theme')==='light'?'light':'dark');const listener=(event:MouseEvent)=>{if(!(event.target as Element).closest('.icon-button'))return;apply(root.dataset.theme==='light'?'dark':'light')};document.addEventListener('click',listener);return()=>document.removeEventListener('click',listener)},[]);return null}
