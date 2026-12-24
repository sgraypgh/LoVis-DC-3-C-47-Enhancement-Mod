    {
        const page = LovisDC3LogbookPage.prototype;
        const showTab = page.showTab;
        const showSettingsPage = page.showSettingsPage;
        const onAfterRender = page.onAfterRender;
        const refreshOwnerLog = page.refreshOwnerLog;

        page.showTab = function() {
            return showTab.call(this, "tab-settings");
        };
        page.showSettingsPage = function() {
            return showSettingsPage.call(this, "fault-tests");
        };
        page.refreshFirstRun = async function() {
            // Record creation belongs to the public Logbook, not the tester.
        };
        page.refreshOwnerLog = async function() {
            await refreshOwnerLog.call(this);
            if (this.testerOwnerStatus) {
                this.testerOwnerStatus.textContent = this.ownerReceipt && this.ownerReceipt.status === "log_read"
                    ? "OWNER LOG AVAILABLE. CHECK EACH TEST'S GUARDS."
                    : "AIRCRAFT OWNER NOT READY. CHECK THE LOGBOOK OR TEST RECOVERY.";
            }
        };
        page.onAfterRender = function(node) {
            const root = this.rootRef.instance;
            root.classList.add("lovis-tester-only");
            const header = root.querySelector(".lovis-hdr");
            header.querySelector(".lovis-title").textContent = "LOVIS TESTING";
            this.testerOwnerStatus = document.createElement("div");
            this.testerOwnerStatus.className = "lovis-note";
            this.testerOwnerStatus.setAttribute("role", "status");
            this.testerOwnerStatus.setAttribute("aria-live", "polite");
            this.testerOwnerStatus.textContent = "WAITING FOR AIRCRAFT OWNER.";
            header.appendChild(this.testerOwnerStatus);
            onAfterRender.call(this, node);
        };
    }
