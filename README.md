# disk-perf-git-and-pnpm

This repo aims to prove that something is wrong with APFS on macOS, but is also a good stress test in general when changing machine tooling that wants to oberve fs events (such as security tooling / EDR / virus scanners / etc).


## The Test

Steps:
1. Setup 
2. Gather Results 
3. Report / PR with your Results ❤️

### Setup

Have Node.js >= 22.11.0 and pnpm 10.2.1 installed.

<details>
<summary>Optional version managers</summary>

[proto](https://moonrepo.dev/proto), [Volta](https://volta.sh/), and [mise](https://mise.jdx.dev/) can help manage the toolchain. The repository pins Node.js 22.11.0 and pnpm 10.2.1 for Volta in `package.json`, and pnpm 10.2.1 for mise in `mise.toml`. No `.prototools` file is committed, so check the versions proto selects.

</details>

Check the versions your commands actually run before filling the cache:

```bash
node --version
pnpm --version
```

```bash
git clone https://github.com/NullVoxPopuli/disk-perf-git-and-pnpm.git
cd disk-perf-git-and-pnpm

pnpm install # Fill the cache so we don't hit the network during testing
```

### Gather Results

On macOS, Linux, or Git Bash, run both tests with one command. Pass a number to repeat them:

```bash
./bench.sh 3
```

To run the tests by hand:

Since you've installed all the dependencies already,
we can start with the _clean_ test:
```bash 
time ( git clean -Xfd; git clean -fd )
```


Windows Powershell:
```powershell
(Measure-Command { git clean -Xfd; git clean -fd }).ToString()
```

And then once that finishes, we can run the _install_ test:
```bash
time ( pnpm install )
```

Windows Powershell:
```powershell
(Measure-Command { pnpm install }).ToString()
```

### Five-worktree benchmark

After the setup `pnpm install` has filled the pnpm store, run this from the original checkout on macOS or Linux (including WSL):

```bash
node benchmark-worktrees.mjs
```

To compare filesystems with forced pnpm hardlinks, put the pnpm store on the same filesystem as each checkout and run:

```bash
BENCHMARK_PNPM_STORE_DIR=/path/on/that/filesystem/pnpm-store \
BENCHMARK_PNPM_IMPORT_METHOD=hardlink node benchmark-worktrees.mjs
```

The script creates **five fresh worktrees** at the same commit in a temporary directory next to the checkout. It times each creation, installs dependencies in each worktree with `pnpm install --offline --frozen-lockfile`, then times each removal with `git worktree remove --force`. The five worktrees remain present until all five installs finish, so the storage figures show their combined footprint. The script removes its temporary worktrees after the run, including if a command fails. It does not remove the original checkout.

The output includes individual and five-worktree total times, directory sizes before and after install, the change in free disk space at each phase, and growth of the pnpm store. The directory sizes reported by `du` can count shared or hard-linked pnpm files more than once. The free-space change shows allocation on the mounted filesystem; with a layer such as VDO underneath it, this does not measure the layer's physical storage consumption. Free-space measurements can also vary if other programs write to the disk during the run. If the pnpm store is on a different filesystem, its size change is reported separately.

Please report the **five-worktree totals**, not a single-worktree time, in this separate table. Add the individual results or the full script output in your PR if you want to show variation between worktrees.

| Date | CPU | RAM (GB) | OS | FileSystem | Disk | 5 creates (s) | 5 installs (s) | 5 removals (s) | Fresh size (MiB) | Installed size (MiB) | Disk used after installs (GiB) | Disk reclaimed (GiB) | Net disk used (GiB) | Store growth (MiB) | Notable Software Changes |
|------|-----|----------|----|------------|------|--------------:|---------------:|---------------:|-----------------:|---------------------:|---------------------:|---------------------:|--------------------:|-------------------:|--------------------------|
| 2026-09-28 | Intel Core i5-13420H | 16 | Fedora Linux 44 | ext4 | WD PC SN740 NVMe | 0.21 | 99.54 | 15.21 | 72.8 | 12943.8 | 2.72 | 2.72 | 0.00 | 0.0 | Mean of 2 runs; forced hardlinks; warm local pnpm store |
| 2026-09-28 | Intel Core i5-13420H | 16 | Fedora Linux 44 | XFS on VDO | WD PC SN740 NVMe | 0.22 | 96.65 | 28.25 | 68.1 | 13640.4 | 1.21 | 1.21 | 0.00 | 0.0 | Mean of 2 runs; forced hardlinks; warm local pnpm store; disk use is XFS logical allocation |

The old clean/install result table below remains a separate benchmark; its existing numbers are not five-worktree results.

<details><summary>If using zsh</summary>
  
your time will be `total`.

```bash
0.01s user 0.00s system 94% cpu 0.007 total
#.                              ^ this number
```

and round to the tenths decimal place

</details>

<details><summary>if using bash</summary>

your time will be `real`.

```bash
real    2.02s # this number
user    0.00s
sys     0.01s
```

and round to the tenths decimal place

</details>

<details><summary>How to find your disk info</summary>

#### MacOS

1. Apple Menu
2. "About this Mac" (a window appears)
3. "More Info..." (a window appears)
4. scroll down and click "System Report..." (a window appears)
5. in the left nav of this third window, click "NVMExpress"
  
</details>

### PR your Results back to this Repo

[and interact with the results here](https://markdown-table.nullvoxpopuli.com/?cv=%5B%5B%22%20Clean%20(s)%20%22%2C%22%2300aa00%22%2C%22%23aa0000%22%5D%2C%5B%22%20Install%20(s)%20%22%2C%22%2300aa00%22%2C%22%23aa0000%22%5D%2C%5B%22Clean%20(s)%22%2C%22%235cd472%22%2C%22%23ff5252%22%5D%2C%5B%22Install%20(s)%22%2C%22%235cd472%22%2C%22%23ff5252%22%5D%5D&file=https%3A%2F%2Fraw.githubusercontent.com%2FNullVoxPopuli%2Fdisk-perf-git-and-pnpm%2Frefs%2Fheads%2Fmain%2FREADME.md&key=)

| Date       | CPU                                      | RAM (GB) | Clean (s) | Install (s) | OS                                 | FileSystem            | Disk                                               | Notable Software Changes                                                                                                          |
|------------|------------------------------------------|----------|-----------|-------------|------------------------------------|-----------------------|----------------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------|
| 2025-02-07 | AMD Ryzen 5 7640U 12 Core                | 92       | 6.8       | 5.9         | Ubuntu 24.04.1                     | Ext4                  | WD Black SN850 500GB                               |                                                                                                                                   |
| 2025-02-24 | AMD Ryzen 5 7640U throttle to ~550Mhz    | 92       | 56        | 44          | Ubuntu 24.10                       | Ext4                  | WD Black SN850 500GB                               |                                                                                                                                   |
| 2025-02-07 | AMD Ryzen 9 7900X 12/24 Core             | 64       | 6.0       | 4.3         | Ubuntu 24.04.1                     | Ext4                  | Samsung SSD 980 Pro 2TB                            |                                                                                                                                   |
| 2025-02-07 | AMD Ryzen 9 7900X 12/24 Core             | 64       | 3.3       | 4.0         | Ubuntu 24.04.1                     | tmpfs (ramdisk)       | G.Skill F5-6000J3040G32G                           |                                                                                                                                   |
| 2025-02-09 | Apple M1 Pro                             | 16       | 42.2      | 44.0        | macOS 15.3                         | APFS (Encrypted)      | APPLE SSD AP0512R 500GB                            |                                                                                                                                   |
| 2025-02-08 | Apple M1 Max                             | 64       | 31.5      | 44.2        | macOS 14.7.3                       | APFS (Encrypted)      | APPLE SSD AP1024R 1TB                              |                                                                                                                                   |
| 2025-02-08 | Apple M4                                 | 16       | 29.6      | 31.4        | macOS 15.2                         | APFS (Encrypted)      | APPLE SSD AP1024Z 1TB                              |                                                                                                                                   |
| 2025-02-09 | AMD Ryzen 7 7800X3D 8 Core               | 32       | 17.1      | 16.1        | Ubuntu 22.04.3                     | Ext4                  | Corsair MP600 PRO LPX                              |                                                                                                                                   |
| 2025-02-09 | AMD Ryzen 7 7800X3D 8 Core               | 32       | 65.5      | 42.3        | Windows 10 Pro 22H2                | NTFS                  | Corsair MP600 PRO LPX                              |                                                                                                                                   |
| 2025-02-09 | AMD Ryzen 5 7800X3D 8 Core               | 64       | 69.5      | 73.3        | Windows 11 Pro 23H2                | NTFS                  | WD Black SN850x 2TB                                |                                                                                                                                   |
| 2025-02-09 | AMD Ryzen 5 7800X3D 8 Core               | 64       | 23.7      | 19.0        | W11 Pro 23H2 / WSL2 / Ubuntu 24.04 | Ext4                  | WD Black SN850x 2TB                                |                                                                                                                                   |
| 2025-02-10 | Intel i5-1145G7 8 Core                   | 32       | 1.9       | 15.3        | Debian Trixie                      | Ext4                  | BC711 NVMe SK hynix 512GB                          |                                                                                                                                   |
| 2025-02-12 | Apple M1 Max                             | 32       | 71.4      | 87.7        | macOS 14.6.1                       | APFS (Encrypted)      | APPLE SSD AP2048R 2TB                              |                                                                                                                                   |
| 2025-02-12 | Apple M4 Pro (14 Cores)                  | 48       | 30.1      | 65.1        | macOS 15.3                         | APFS (Encrypted)      | APPLE SSD AP2048Z 2TB                              |                                                                                                                                   |
| 2025-02-13 | Apple M1 Ultra                           | 64       | 45.2      | 137.5       | macOS 15.3                         | APFS                  | APPLE SSD AP1024R 1TB                              |                                                                                                                                   |
| 2025-02-14 | Apple M2 Max (6 vCPU)                    | 16       | 3.2       | 12          | Ubuntu 24.04                       | Ext4                  | APPLE SSD AP1024Z                                  | Parallels VM                                                                                                                      |
| 2025-02-14 | Apple M2 Max (6 vCPU)                    | 16       | 2.8       | 11.9        | Ubuntu 24.04                       | Ext4 LVM2 Encrypted   | APPLE SSD AP1024Z                                  | Parallels VM                                                                                                                      |
| 2025-02-14 | Apple M2 Max (6 vCPU)                    | 16       | 1.6       | 10.7        | Ubuntu 24.04                       | tmpfs (ramdisk)       | Hynix LPDDR5 / Virtual RAM                         | Parallels VM                                                                                                                      |
| 2025-02-15 | Apple M1 Pro                             | 32       | 44.5      | 50.2        | macOS 15.3                         | APFS (Encrypted)      | APPLE SSD AP0512R 500GB                            |                                                                                                                                   |
| 2025-02-19 | Apple M1                                 | 16       | 37.8      | 33.3        | macOS 15.3.1                       | APFS (Encrypted)      | APPLE SSD AP0512Q 500GB                            |                                                                                                                                   |
| 2025-02-19 | Apple M1 Pro                             | 16       | 59.4      | 69.1        | macOS 14.7.3                       | APFS (Encrypted)      | APPLE SSD AP1024R 1TB                              |                                                                                                                                   |
| 2025-02-21 | Apple M3                                 | 16       | 36.23     | 30.3        | macOS 15.3                         | APFS                  | APPLE SSD AP0256Z 256GB                            |                                                                                                                                   |
| 2025-02-20 | Apple M4 Max (16 Cores)                  | 128      | 36.7      | 64.5        | macOS 15.2                         | APFS (Encrypted)      | APPLE SSD AP2048Z 2TB                              |                                                                                                                                   |
| 2025-02-20 | Apple M3                                 | 24       | 46.6      | 44.6        | macOS ??                           | APFS                  | APPLE SSD AP1024Z 1TB                              |                                                                                                                                   |
| 2025-02-21 | Intel Core i7 14700K (20 Cores)          | 64       | 3.1       | 13.8        | W10 22H2 / WSL2 / Ubuntu 24.04     | Ext4                  | WD Black 2TB SN850                                 |                                                                                                                                   |
| 2025-02-22 | Apple M3 Pro                             | 18       | 37.7      | 40          | macOS 15.3                         | APFS                  | APPLE SSD AP1024Z 1TB                              |                                                                                                                                   |
| 2025-02-24 | Apple M2 Pro                             | 32       | 34.6      | 32.0        | macOS 13.6                         | APFS                  | APPLE SSD AP0512Z                                  |                                                                                                                                   |
| 2025-02-25 | Apple M3                                 | 16       | 34.213    | 27.851      | macOS 15.3.1                       | APFS                  | APPLE SSD AP1024Z                                  |                                                                                                                                   |
| 2025-02-25 | Apple M3 Pro (12 Core, 6p6e)             | 36       | 47.8      | 52.6        | macOS 14.7.4                       | APFS                  | APPLE SSD AP0512Z 500GB                            |                                                                                                                                   |
| 2025-02-25 | Apple M3 Pro (12 Core, 6p6e)             | 36       | 32        | 53.3        | macOS 14.7.4                       | APFS                  | APPLE SSD AP0512Z 500GB                            | Spotlight disabled                                                                                                                |
| 2025-02-25 | Apple M3 Pro (12 Core, 6p6e)             | 36       | 26.3      | 19.9        | macOS 14.7.4                       | APFS                  | APPLE SSD AP0512Z 500GB                            | Spotlight disabled, `csrutil disable`                                                                                             |
| 2025-02-26 | Apple M2 Max (12 Core, 8p4e)             | 32       | 41.4      | 39.8        | macOS 15.3.1                       | APFS (Encrypted)      | APPLE SSD AP1024Z 1TB                              | Spotlight disabled, Kandji, SentinelOne                                                                                           |
| 2025-02-26 | Apple M4 Pro (14 Cores) (6 core vCPU)    | 6        | 2.5       | 16.9        | Ubuntu 24.10                       | Ext4 Unencrypted      | APPLE SSD AP2048Z 2TB                              | UTM VM                                                                                                                            |
| 2025-02-28 | Apple M2 Max (6 vCPU)                    | 16       | 11.9      | 15.7        | Ubuntu 24.04.2                     | Ext4 LVM2 Encrypted   | APPLE SSD AP1024Z                                  | Parallels VM, SentinelOne                                                                                                         |
| 2025-02-28 | Apple M2 Max (6 vCPU)                    | 16       | 9.1       | 13.3        | Ubuntu 24.04.2                     | tmpfs (ramdisk)       | Hynix LPDDR5 / Virtual RAM                         | Parallels VM, SentinelOne                                                                                                         |
| 2025-04-26 | Intel(R) Core(TM) i7-9750H CPU @ 2.60GHz | 32       | 103.98    | 116.62      | macOS 15.4.1                       | APFS (Encrypted)      | Apple SSD AP1024N                                  |                                                                                                                                   |
| 2025-04-27 | Apple M4 Pro (14 Core, 10p4e)            | 48       | 64.48     | 145.40      | macOS 15.3.2                       | APFS (Encrypted)      | Apple SSD AP1024Z                                  |                                                                                                                                   |
| 2025-04-27 | Apple M4 Pro (14 Core, 10p4e)            | 48       | 3.209     | 17.302      | Ubuntu 24.04.2                     | btrfs                 | Apple SSD AP1024Z                                  | Ubuntu machine running in OrbStack                                                                                                |
| 2025-10-06 | Apple M2 Max (12 Core, 8p4e)             | 32       | 46.730    | 54.603      | macOS 15.5                         | APFS (Encrypted)      | Apple SSD AP1024Z 1TB                              | Kandji, Code42, SentinelOne, tested in excluded directory                                                                         |
| 2025-10-07 | Apple M3 Air (8 Core, 4p4e)              | 16       | 34.104    | 29.293      | macOS 15.7                         | APFS (Encrypted)      | Apple SSD AP0512Z 500GB                            | Kandji, SentinelOne, tested in excluded directory                                                                                 |
| 2025-10-10 | Apple M4 Pro (12p4e)                     | 64       | 42.021    | 67.776      | macOS 15.6.1                       | APFS (Encrypted)      | Apple SSD AP1024Z 1TB                              | Kandji, SentinelOne, Cyberhaven, tested in excluded directory                                                                     |
| 2025-10-14 | AMD Ryzen 7 5800X3D                      | 64       | 100       | 401         | Windows 11 25H2                    | ReFS (Dev Drive, 4KB) | Samsung 980 PRO 2TB                                | Windows Defender Async scanning, git, pnpm , folder excluded                                                                      |
| 2025-10-14 | AMD Ryzen 7 5800X3D                      | 64       | 111       | 120         | Windows 11 25H2                    | NTFS (BitLocker, 4KB) | Samsung 960 EVO 1TB                                | Windows Defender Sync scanning, git, pnpm folder excluded                                                                         |
| 2026-03-05 | Apple M2 Pro (12 Core, 8p4e)             | 16       | 45        | 42          | macOS 26.2                         | APFS                  | Apple SSD AP0512Z 500GB                            |                                                                                                                                   |
| 2026-06-02 | Apple M1 Max                             | 64       | 46        | 51          | macOS 26.5.1                       | APFS                  | APPLE SSD AP2048R 2TB                              |                                                                                                                                   |
| 2026-07-02 | AMD Ryzen AI 7 PRO 350                   | 64       | 2.4       | 8.2         | Debian GNU/Linux 13 (trixie)       | Ext4                  | Samsung SSD 990 PRO 2TB                            | kernel: 7.0.12+deb13-amd64                                                                                                        |
| 2026-07-02 | AMD EPYC 7313P 16 Core                   | 251      | 35.4      | 17.6        | Debian GNU/Linux 12 (bookworm)     | ZFS (mirror)          | SanDisk SDLL1HLR076TCAA1 7.68TB SAS (2-way mirror) | Run in a Docker container on TrueNAS SCALE (kernel 6.12.91-production+truenas); tested on a mounted ZFS volume (2-way SSD mirror) |
| 2026-07-02 | AMD Ryzen 9 5950X 16 Core                | 64       | 76.8      | 61.7        | Windows 11 Pro 25H2                | NTFS (4KB)            | Corsair MP600 PRO XT 4TB                           | Windows Defender real-time (sync) scanning, folder not excluded                                                                   |
| 2026-07-02 | Intel Core i9-14900HX (24 Cores)         | 32       | 2.1       | 9.1         | Ubuntu 26.04 LTS                   | ext4                  | SK hynix Platinum P41/PC801 1TB                    |                                                                                                                                   |
| 2026-07-02 | 11th Gen Intel(R) Core(TM) i7-1165G7     | 64       | 8.152     | 30.718      | Fedora Linux 44                    | btrfs                 | CRUCIAL M.2 SSD P3 CT4000P3SSD8 4TB                |                                                                                                                                   |
| 2026-07-03 | Apple M5 Pro (18 Core, 6p12e)            | 48       | 32.0      | 34.9        | macOS 26.5.1                       | APFS                  | APPLE SSD AP1024Z 1TB                              |                                                                                                                                   |
| 2026-07-03 | Apple M5 Pro (18 Core, 6p12e)            | 48       | 30.4      | 34.4        | macOS 26.5.1                       | APFS                  | APPLE SSD AP1024Z 1TB                              | ~/dev Spotlight exclusion; negligible impact                                                                                      |
| 2026-07-03 | Apple M5 Pro (18 Core, 6p12e)            | 48       | 2.9       | 14.6        | Ubuntu 26.04 LTS                   | btrfs                 | APPLE SSD AP1024Z 1TB                              | Linux machine running in OrbStack (kernel 7.0.11-orbstack); native FS, not a mounted macOS folder                                 |
| 2026-07-03 | Apple M5 Max (18 Core, 6p12e)            | 128      | 35.6      | 31.7        | macOS 26.5.1                       | APFS                  | APPLE SSD AP4096Z 4TB                              | ~/Source Spotlight exclusion                                                                                                      |
| 2026-07-03 | AMD Ryzen 9 9950X 16 Core                | 64       | 2.1       | 7.9         | Pop!_OS 22.04 LTS                  | Ext4 (LUKS)           | Micron 2300 NVMe 1024GB                            | kernel: 7.0.11-76070011-generic                                                                                                   |
| 2026-07-03 | AMD Ryzen 9 9950X 16 Core                | 64       | 1.5       | 8.7         | Pop!_OS 22.04 LTS                  | tmpfs (ramdisk)       | Micron 2300 NVMe 1024GB                            | tmpfs repo (/dev/shm); pnpm store on disk; kernel: 7.0.11-76070011-generic                                                        |
| 2026-07-03 | AMD Ryzen 9 9950X 16 Core                | 64       | 1.3       | 7.6         | Pop!_OS 22.04 LTS                  | tmpfs (ramdisk)       | Micron 2300 NVMe 1024GB                            | tmpfs repo + warm pnpm store on /dev/shm; kernel: 7.0.11-76070011-generic                                                         |
| 2026-07-03 | AMD Ryzen 9 7945HX                       | 64       | 12.7      | 31.2        | Pop!_OS 24.04 LTS                  | Ext4                  | KINGSTON SNV2S250G 250GB                           | kernel: 6.17.4-76061704-generic                                                                                                   |
| 2026-08-12 | Apple M1                                 | 8        | 6.9       | 20          | Fedora Asahi Remix 44              | btrfs                 | APPLE SSD AP0512Q 500GB                            | swapped macOS entirely with Linux                                                                                                 |
| 2026-08-12 | Apple M4 Air (10 Core, 4p6e)             | 16       | 31.7      | 32.5        | macOS 26.5.1                       | APFS (Encrypted)      | APPLE SSD AP0256Z 256GB                            | Spotlight indexing enabled, no EDR                                                                                                |
| 2026-08-12 | Apple M4 Air (10 Core, 4p6e)             | 16       | 33.0      | 31.8        | macOS 26.5.1                       | APFS (Encrypted)      | APPLE SSD AP0256Z 256GB                            | Spotlight disabled                                                                                                                |
| 2026-08-12 | Intel Core i5-12400 (6 Core, 12T)        | 32       | 2.4       | 9.8         | Debian GNU/Linux 13 (trixie)       | ext4                  | XPG GAMMIX S11 Pro 512GB                           | kernel: 6.18.42-x64v3-xanmod1                                                                                                     |
| 2026-08-12 | Intel Core i5-12400 (6 Core, 12T)        | 32       | 1.4       | 9.1         | Debian GNU/Linux 13 (trixie)       | tmpfs (ramdisk)       | G.Skill + Corsair DDR4-3600 32GB                   | tmpfs repo (/dev/shm); pnpm store on disk; kernel: 6.18.42-x64v3-xanmod1                                                          |
| 2026-08-21 | Apple M1 (8 Core, 4p4e)                  | 16       | 2.8       | 12.3        | NixOS 26.11                        | ext4 (LUKS)           | APPLE SSD AP1024Q 1TB                              | Asahi Linux; kernel: 7.1.8; Prisma 5.22 engines from Nix                                                                          |
| 2026-08-21 | AMD Ryzen 3 5300U                        | 16       | 35.7      | 43.9        | Fedora Linux 44                    | btrfs                 | SK hynix BC711 256GB                               | kernel: 7.1.8-200.fc44.x86_64                                                                                                     |
| 2026-08-21 | AMD Ryzen 3 5300U                        | 16       | 8.5       | 26.5        | Fedora Linux 44                    | Ext4                  | SK hynix BC711 256GB                               | kernel: 7.1.8-200.fc44.x86_64                                                                                                     |
| 2026-08-21 | Intel Core i5-9600K (6 Core)             | 64       | 5.8       | 16.2        | Linux Mint 22.1                    | Ext4                  | WD WDBRPG5000ANC-WRSN 500GB                        | kernel: 6.8.0-137-generic; node 24.13.0 / pnpm 10.2.1                                                                             |
| 2026-08-21 | Apple M3 Pro (12 Core, 6p6e)             | 18       | 42.3      | 34.1        | macOS 26.5.2 (25F84)               | APFS (Encrypted)      | APPLE SSD AP1024Z 1TB                              | Spotlight indexing enabled, no EDR; node 22.15.0 / pnpm 10.2.1                                                                    |
| 2026-08-22 | AMD Ryzen 9 5950X 16 Core                | 32       | 20.7      | 13.7        | NixOS 26.05                        | ZFS                   | WD Black SN850X 1TB                                | kernel: 6.18.44                                                                                                                   |
| 2026-08-21 | Apple M1 Pro (10 Core, 8p2e)             | 16       | 47.7      | 55.3        | macOS 26.6.2                       | APFS (Encrypted)      | APPLE SSD AP1024R 1TB                              |                                                                                                                                   |
| 2026-10-13 | Intel Core Ultra 7 258V (8 threads)      | 30       | 5.1       | 19.1        | Omarchy (Arch-based, kernel 7.2.5) | btrfs                 | KIOXIA KBG60ZNS1T02 1TB NVMe                       | median of 4 runs                                                                                                                  |
| 2026-10-22 | Intel Core i7-14790F | 64 | 22.5 | 23.0 | macOS 15.8.1 | APFS | INTEL Optane 905p 480G | 5-run mean; Spotlight enabled; SIP custom configuration
----------------------

## What to do for now?

If you're using macOS, and your file system performance is unbearable, there are some options:

- https://gist.github.com/boxabirds/b92fec28c58e6c2cc9513f16c2bbeb91
  - Put everything in a RAM disk: 
  - or OverlayFS via Docker 
- use a Linux VM to get ext4 speeds
- (M1 & M2 macs) switch to Asahi Linux :) - https://asahilinux.org/
