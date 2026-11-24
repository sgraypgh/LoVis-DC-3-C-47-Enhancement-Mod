using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;

namespace Lovis
{
    public sealed class MsfsLandingLightEvents : IDisposable
    {
        private readonly Dictionary<uint, string> operations = new Dictionary<uint, string>();
        private IntPtr connection;

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr LoadLibraryW(string path);
        [DllImport("SimConnect.dll", CharSet = CharSet.Ansi)]
        private static extern int SimConnect_Open(out IntPtr handle, string name, IntPtr window,
            uint message, IntPtr signal, uint config);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_Close(IntPtr handle);
        [DllImport("SimConnect.dll", CharSet = CharSet.Ansi)]
        private static extern int SimConnect_MapClientEventToSimEvent(IntPtr handle, uint id, string name);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_TransmitClientEvent(IntPtr handle, uint objectId,
            uint id, uint data, uint group, uint flags);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_GetLastSentPacketID(IntPtr handle, out uint packet);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_GetNextDispatch(IntPtr handle, out IntPtr data, out uint size);

        private static void Check(int result, string operation)
        {
            if (result < 0)
                throw new InvalidOperationException(operation + " failed: HRESULT 0x" +
                    result.ToString("X8"), Marshal.GetExceptionForHR(result));
        }

        private void Track(int result, string operation)
        {
            Check(result, operation);
            uint packet;
            Check(SimConnect_GetLastSentPacketID(connection, out packet), "Track SimConnect request");
            operations[packet] = operation;
        }

        public MsfsLandingLightEvents(string libraryPath)
        {
            if (IntPtr.Size != 8)
                throw new PlatformNotSupportedException("Use 64-bit PowerShell.");
            if (!File.Exists(libraryPath))
                throw new FileNotFoundException("SimConnect client DLL not found.", libraryPath);
            if (LoadLibraryW(Path.GetFullPath(libraryPath)) == IntPtr.Zero)
                throw new Win32Exception(Marshal.GetLastWin32Error(), "Cannot load SimConnect.");
            Check(SimConnect_Open(out connection, "LoVis landing-light test",
                IntPtr.Zero, 0, IntPtr.Zero, 0), "Connect to MSFS");
            try
            {
                Track(SimConnect_MapClientEventToSimEvent(connection, 1, "LANDING_LIGHTS_ON"), "Map landing lights on");
                Track(SimConnect_MapClientEventToSimEvent(connection, 2, "LANDING_LIGHTS_OFF"), "Map landing lights off");
                Track(SimConnect_MapClientEventToSimEvent(connection, 3, "BATTERY1_SET"), "Map SHIP battery switch");
            }
            catch
            {
                Dispose();
                throw;
            }
        }

        public void SetShip(bool on)
        {
            if (connection == IntPtr.Zero)
                throw new ObjectDisposedException("MsfsLandingLightEvents");
            Track(SimConnect_TransmitClientEvent(connection, 0, 3, on ? 1u : 0u, 1, 0x10),
                on ? "Turn SHIP on" : "Turn SHIP off");
        }

        public void Set(bool on)
        {
            if (connection == IntPtr.Zero)
                throw new ObjectDisposedException("MsfsLandingLightEvents");
            Track(SimConnect_TransmitClientEvent(connection, 0, on ? 1u : 2u, 0, 1, 0x10),
                on ? "Turn landing lights on" : "Turn landing lights off");
        }

        public void CheckMessages()
        {
            if (connection == IntPtr.Zero)
                throw new ObjectDisposedException("MsfsLandingLightEvents");
            while (true)
            {
                IntPtr data;
                uint size;
                int result = SimConnect_GetNextDispatch(connection, out data, out size);
                if (result == unchecked((int)0x80004005))
                    return;
                Check(result, "Receive SimConnect response");
                if (size < 12)
                    throw new InvalidDataException("Truncated SimConnect message.");
                int type = Marshal.ReadInt32(data, 8);
                if (type == 0) return;
                if (type == 3) throw new IOException("MSFS disconnected during the light test.");
                if (type == 1)
                {
                    if (size < 24) throw new InvalidDataException("Truncated SimConnect exception.");
                    uint packet = unchecked((uint)Marshal.ReadInt32(data, 16));
                    string operation;
                    if (!operations.TryGetValue(packet, out operation)) operation = "unknown request " + packet;
                    throw new InvalidOperationException("SimConnect exception " + Marshal.ReadInt32(data, 12) +
                        " during " + operation + " (parameter index " + Marshal.ReadInt32(data, 20) + ").");
                }
            }
        }

        public void Dispose()
        {
            if (connection != IntPtr.Zero)
            {
                SimConnect_Close(connection);
                connection = IntPtr.Zero;
            }
        }
    }
}
