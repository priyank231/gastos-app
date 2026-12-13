@echo off
rem Avisos de la app de gastos. Doble clic para arrancar (o desde el Programador de tareas al iniciar sesión).
cd /d "%~dp0"
py -m pip install -q -r requirements.txt
py gastos_notifier.py
