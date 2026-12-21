import { mount } from 'svelte'
import './estilo.css'
import App from './App.svelte'
import { idioma } from './textos.js'

document.documentElement.lang = idioma
mount(App, { target: document.body })
