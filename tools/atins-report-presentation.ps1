$atinsReportColumns = @(
    @{ Label = "Kryterium (ID)"; Expression = { $_.Area } }
    @{ Label = "Status"; Expression = { $_.Status } }
    @{ Label = "Ustalenie"; Expression = { $_.Observation } }
    @{ Label = "Dowód / zakres"; Expression = { $_.Evidence } }
)

$atinsReportNotice = "=== Raport automatycznej kontroli technicznej. Wymaga weryfikacji przez prowadzącego. ==="
$atinsReportLegend = @(
    "Objaśnienia statusów i kodów dowodów"
    "PASS — kontrola potwierdziła zgodność z kryterium w swoim zakresie."
    "WARN — ustalenie wymaga wyjaśnień lub sprawdzenia przez prowadzącego."
    "FAIL — dany warunek kontroli technicznej nie został spełniony."
    "INFO — informacja o znalezisku lub o pominiętym zakresie kontroli."
    "STATIC_VERIFIED — ustalenie potwierdzone bezpośrednio w danych źródłowych."
    "STATIC_HEURISTIC — wykryto wskaźnik tekstowy; jego działanie wymaga osobnej weryfikacji."
    "NOT_VERIFIED — danej właściwości nie zweryfikowano."
    "NOT_APPLICABLE — dana kontrola nie dotyczy wskazanego zakresu."
    "STATIC_ONLY — kontrola ogranicza się do odczytu danych."
    "STATIC_CHECK — ustalenie pochodzi z kontroli statycznej."
    "HITL — weryfikacja przez prowadzącego."
    "Brak wykrytego wskaźnika nie potwierdza braku implementacji."
    "Na podstawie raportu nie należy automatycznie wystawiać oceny ani podejmować decyzji o zaliczeniu."
)
