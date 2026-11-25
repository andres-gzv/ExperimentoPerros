import React from 'react';
import { Database, Cpu, Sun, Moon } from 'lucide-react';
import { isSupabaseConnected } from '../services/supabase';
import { useTheme } from '../context/ThemeContext';

export const Header: React.FC = () => {
  const connected = isSupabaseConnected();
  const { isDark, toggleTheme } = useTheme();

  return (
    <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-40 shadow-xs transition-colors">
      <div className="max-w-6xl mx-auto px-4 py-1.5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-900 dark:bg-blue-800 flex items-center justify-center text-white font-bold text-sm shadow-xs">
            UV
          </div>
          <div>
            <h1 className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 leading-tight">
              Universidad de Valparaíso
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:block leading-none">
              Escuela de Ingeniería Informática · Estudio de Validación de Modelos
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {connected ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              <Database className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              Supabase Conectado
            </span>
          ) : (
            <span 
              title="Supabase no configurado en .env. Los datos se guardan localmente para pruebas."
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
            >
              <Cpu className="w-3 h-3 text-amber-600 dark:text-amber-400" />
              Modo Local / Demo
            </span>
          )}

          {/* Botón de Modo Oscuro con icono y texto claro */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Alternar modo oscuro"
            title={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer font-medium text-xs select-none shadow-xs"
          >
            {isDark ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>Modo Claro</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-slate-600" />
                <span>Modo Oscuro</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
