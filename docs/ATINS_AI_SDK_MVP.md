# ATINS AI SDK — aktywacja i odbiór raportów

## Aktywacja po zgodzie prowadzącego

1. Po zatwierdzeniu poprawki R12 opublikuj ją zgodnie z uzgodnionym procesem. Przed aktywacją sprawdź, że `main` zawiera poprawkę. W **Settings → Secrets and variables → Actions → Variables** zanotuj aktualny stan `ATINS_AI_SDK_REVIEW`, a następnie ustaw wartość `true`. Workflow korzysta z jednej zmiennej dla TB i ZPWC. Pozostaw istniejący token odczytu i certyfikat raportu.
2. W **Actions → Validate student submission → Run workflow** wybierz ref `main`. Uruchom dwa oddzielne testy z parametrem `milestone` równym kolejno `TB` i `ZPWC`. Dla każdego podaj `student_login`, `repository` oraz `branch` istniejącego, zatwierdzonego zgłoszenia testowego. Login musi należeć do listy `TB` lub `CHMURA`, odpowiednio dla wybranego profilu. Repozytorium musi odpowiadać wpisowi dla loginu w `repositories`. Tryb ręczny nie publikuje komentarzy.
3. Dla każdego Run ID sprawdź `STATIC_PRECHECK_COMPLETED`, `REPORT_ENCRYPTION_COMPLETED` oraz obecność artefaktu `atins-precheck-report`. Pobierz raport przez poniższy skrypt i lokalnie porównaj `AI SDK profile` z wybranym profilem. Jeśli zatwierdzone zgłoszenie nie zawiera potrzebnych konstrukcji, komunikaty `WARN` pozostają wskazówkami do ręcznego sprawdzenia. Wynik z obecnymi wskaźnikami potwierdza lokalny test syntetyczny.
4. Przy niepowodzeniu przywróć poprzedni stan `ATINS_AI_SDK_REVIEW` (np. `false` albo brak zmiennej). Artefakty pozostają dostępne zgodnie z retencją siedmiu dni. Decyzję o pozostawieniu aktywacji podejmuje prowadzący na podstawie obu raportów.

## Odczyt ustaleń

| Obszar | Interpretacja |
| --- | --- |
| Zależność `ai` | `STATIC_VERIFIED` potwierdza deklarację w głównym `package.json`. |
| Pakiety `@ai-sdk/*`, integracja SDK (`AI invocation`), timeout, retry, fallback i obsługa błędów | `STATIC_HEURISTIC` oznacza wykrycie nazwy pakietu lub wzorca tekstowego. Skuteczność rozwiązania wymaga osobnej weryfikacji. |
| `HTTP runtime` i `External AI runtime` (oba profile) | `NOT_VERIFIED`. Workflow nie uruchamia kodu projektu, nie wysyła prób do wdrożenia i nie wywołuje modeli. |
| `AI SDK scope` | `NOT_APPLICABLE` dla lokalnego zakresu S5 w TB. `NOT_VERIFIED` dla wdrożenia chmurowego w ZPWC. |

Raport wspiera ocenę prowadzącego. Wskaźniki tekstowe mogą pochodzić z komentarzy lub niezwiązanego kodu, a ich brak może wynikać ze struktury projektu albo innego API. Ocena i decyzja o zaliczeniu pozostają ręczne.

## Odbiór na Windows

Wystarczy GitHub CLI z istniejącym logowaniem do repozytorium, certyfikat odbiorcy z dostępnym kluczem prywatnym w magazynie Windows i Notepad++. W Windows PowerShell 5.1 lub PowerShell 7 uruchom z katalogu repozytorium:

```powershell
$runId = Read-Host 'Run ID (TB or ZPWC)'
.\tools\ATINS-Get-PrecheckReport.ps1 -RunId $runId
```

Skrypt pobiera dokładnie `atins-precheck-report` z centralnego repozytorium. Zapisuje raport UTF-8 w osobnym katalogu pod `%LOCALAPPDATA%\ATINS\PrecheckReports` i otwiera go w Notepad++. Parametr `-NoOpen` zapisuje raport bez uruchamiania edytora. Ścieżka do pliku jest wypisywana lokalnie. Zachowaj jawne pliki w katalogu lokalnym i nie dołączaj ich do zgłoszeń ani zmian w Git.
